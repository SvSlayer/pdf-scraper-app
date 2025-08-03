import requests
import xml.etree.ElementTree as ET
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from urllib.parse import quote_plus
import os
from dotenv import load_dotenv
import logging
import io
import zipfile
import time

# --- KONFIGURASI AWAL ---
load_dotenv()
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')

# --- KONSTANTA & CACHE ---
PAGE_SIZE = 25
MAX_KEYWORD_LENGTH = 100
# [TAMBAHAN] Konfigurasi Cache
SEARCH_CACHE = {}  # Dictionary untuk menyimpan cache
CACHE_DURATION_SECONDS = 900  # 15 menit

# --- URL & FETCHERS ---
# (Tidak ada perubahan di sini)
API_ENDPOINTS = {
    "arxiv": "http://export.arxiv.org/api/query",
    "semantic_scholar": "https://api.semanticscholar.org/graph/v1/paper/search"
}

# --- FUNGSI PENGAMBIL DATA ---
# (Tidak ada perubahan pada fungsi fetch_arxiv_data dan fetch_semantic_scholar_data)
def fetch_arxiv_data(params):
    """Mengambil data dari API publik arXiv (XML)."""
    try:
        response = requests.get(API_ENDPOINTS["arxiv"], params=params)
        response.raise_for_status()
        root = ET.fromstring(response.content)
        namespace = {'arxiv': 'http://www.w3.org/2005/Atom'}
        papers_data = []
        for entry in root.findall('arxiv:entry', namespace):
            authors_list = [author.find('arxiv:name', namespace).text for author in entry.findall('arxiv:author', namespace)]
            pdf_url = ''
            for link in entry.findall('arxiv:link', namespace):
                if link.get('title') == 'pdf':
                    pdf_url = link.get('href')
                    break
            papers_data.append({
                "title": entry.find('arxiv:title', namespace).text.strip(),
                "authors": ", ".join(authors_list),
                "date": entry.find('arxiv:published', namespace).text.split('T')[0],
                "pdf_url": pdf_url
            })
        return {"success": True, "data": papers_data}
    except requests.exceptions.RequestException as e:
        logging.error(f"arXiv API request failed: {e}")
        return {"success": False, "error": "Could not connect to arXiv. Please try again later."}
    except ET.ParseError as e:
        logging.error(f"Failed to parse arXiv XML response: {e}")
        return {"success": False, "error": "Received an invalid response from arXiv."}
    except Exception as e:
        logging.error(f"An unexpected error occurred in fetch_arxiv_data: {e}")
        return {"success": False, "error": "An unexpected error occurred."}

def fetch_semantic_scholar_data(params):
    """Mengambil data dari API publik Semantic Scholar (JSON)."""
    try:
        response = requests.get(API_ENDPOINTS["semantic_scholar"], params=params)
        response.raise_for_status()
        results = response.json()
        
        papers_data = []
        for paper in results.get('data', []):
            pdf_url = paper.get('openAccessPdf', {}).get('url') if paper.get('openAccessPdf') else ''
            
            papers_data.append({
                "title": paper.get('title', 'No Title'),
                "authors": ", ".join([author['name'] for author in paper.get('authors', [])]),
                "date": paper.get('publicationDate', 'N/A'),
                "pdf_url": pdf_url
            })
        return {"success": True, "data": papers_data}
    except requests.exceptions.RequestException as e:
        logging.error(f"Semantic Scholar API request failed: {e}")
        return {"success": False, "error": "Could not connect to Semantic Scholar. Please try again later."}
    except Exception as e:
        logging.error(f"An unexpected error occurred in fetch_semantic_scholar_data: {e}")
        return {"success": False, "error": "An unexpected error occurred while fetching data."}


FETCHERS = {
    "arxiv": fetch_arxiv_data,
    "semantic_scholar": fetch_semantic_scholar_data
}

# --- APLIKASI FLASK ---
app = Flask(__name__)
CORS(app)

@app.route('/')
def health_check():
    return jsonify({"status": "API is running"}), 200

# --- [PERUBAHAN UTAMA DI SINI] ---
@app.route('/scrape', methods=['POST'])
def handle_scrape():
    data = request.get_json()
    if not data or not all(key in data for key in ['website', 'keyword']):
        return jsonify({"error": "Missing required data"}), 400

    website_choice = data['website']
    search_keyword = data['keyword']
    page = data.get('page', 1)

    if not search_keyword or not search_keyword.strip():
        return jsonify({"error": "Keyword cannot be empty."}), 400
    if len(search_keyword) > MAX_KEYWORD_LENGTH:
        return jsonify({"error": f"Keyword cannot be longer than {MAX_KEYWORD_LENGTH} characters."}), 400

    # [TAMBAHAN] Logika Pengecekan Cache
    # Hanya berlaku untuk Semantic Scholar dan halaman pertama
    if website_choice == 'semantic_scholar' and page == 1:
        cache_key = search_keyword.lower().strip()
        if cache_key in SEARCH_CACHE:
            cached_item = SEARCH_CACHE[cache_key]
            # Periksa apakah cache masih valid (belum kedaluwarsa)
            if time.time() - cached_item['timestamp'] < CACHE_DURATION_SECONDS:
                logging.info(f"Cache hit for keyword: {cache_key}")
                return jsonify(cached_item['data'])

    # Jika tidak ada di cache atau sudah kedaluwarsa, lanjutkan seperti biasa
    offset = (page - 1) * PAGE_SIZE
    params = {}
    if website_choice == "arxiv":
        params = {
            'search_query': search_keyword,
            'start': offset,
            'max_results': PAGE_SIZE
        }
    elif website_choice == "semantic_scholar":
        params = {
            'query': search_keyword,
            'offset': offset,
            'limit': PAGE_SIZE,
            'fields': 'title,authors,publicationDate,openAccessPdf'
        }

    fetcher_function = FETCHERS.get(website_choice)
    if not fetcher_function:
        return jsonify({"error": f"Site '{website_choice}' is not supported."}), 400
    
    results = fetcher_function(params)

    if results["success"]:
        # [TAMBAHAN] Simpan hasil ke cache jika berhasil
        if website_choice == 'semantic_scholar' and page == 1:
            cache_key = search_keyword.lower().strip()
            SEARCH_CACHE[cache_key] = {
                'data': results['data'],
                'timestamp': time.time()
            }
            logging.info(f"Cache stored for keyword: {cache_key}")
        return jsonify(results["data"])
    else:
        return jsonify({"error": results["error"]}), 500

# (Route /download-zip tidak berubah)
@app.route('/download-zip', methods=['POST'])
def download_zip():
    data = request.get_json()
    papers = data.get('papers')

    if not papers or not isinstance(papers, list):
        return jsonify({"error": "Invalid or missing paper data."}), 400

    memory_file = io.BytesIO()

    with zipfile.ZipFile(memory_file, 'w', zipfile.ZIP_DEFLATED) as zf:
        for paper in papers:
            title = paper.get('title', 'Judul Tidak Diketahui')
            
            try:
                url = paper.get('url')
                if not url:
                    logging.warning(f"Skipping '{title}' due to missing URL.")
                    continue

                invalid_chars = ['<', '>', ':', '"', '/', '\\', '|', '?', '*']
                for char in invalid_chars:
                    title = title.replace(char, '')
                filename = f"{title[:150].strip()}.pdf"
                
                headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
                pdf_response = requests.get(url, headers=headers, timeout=20)
                pdf_response.raise_for_status()

                zf.writestr(filename, pdf_response.content)

            except requests.exceptions.RequestException as e:
                logging.error(f"Failed to download '{title}' from {paper.get('url')}: {e}")
                continue
            
            time.sleep(1)

    memory_file.seek(0)

    return send_file(
        memory_file,
        download_name='scraped_papers.zip',
        as_attachment=True,
        mimetype='application/zip'
    )

if __name__ == '__main__':
    app.run(debug=True, port=5000)