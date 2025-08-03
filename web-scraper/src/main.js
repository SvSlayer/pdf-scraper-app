// src/main.js

import './style.css';
import { state } from './state.js';
import { renderCurrentPage, downloadFile } from './ui.js';
import { fetchResults } from './api.js';
import { API_BASE_URL } from './constants.js';

// --- ELEMENT REFERENCES ---
const form = document.getElementById('scrape-form');
const keywordInput = document.getElementById('keyword');
const paginationControls = document.getElementById('pagination-controls');
const resultsContainer = document.getElementById('results-container');
const selectAllCheckbox = document.getElementById('select-all-checkbox');
const downloadCheckedBtn = document.getElementById('download-checked-btn');
const themeToggle = document.getElementById('theme-toggle');

// --- INITIALIZATION ---
function initializeTheme() {
  const storedTheme = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-bs-theme', storedTheme);
  if (storedTheme === 'dark') themeToggle.checked = true;
}

// --- EVENT LISTENERS ---
form.addEventListener('submit', (event) => {
  event.preventDefault();
  state.apiPage = 1;
  state.displayPage = 1;
  state.isNewSearch = true;
  state.keyword = keywordInput.value;
  if (state.keyword) {
    document.getElementById('results-container').innerHTML = '';
    document.getElementById('pagination-controls').innerHTML = '';
    selectAllCheckbox.checked = false;
    fetchResults();
  }
});

paginationControls.addEventListener('click', (e) => {
  e.preventDefault();
  const target = e.target;
  state.isNewSearch = false;

  if (target.id === 'prev-page' && !target.parentElement.classList.contains('disabled')) {
    state.displayPage--;
    renderCurrentPage();
  } else if (target.id === 'next-page' && !target.parentElement.classList.contains('disabled')) {
    state.displayPage++;
    renderCurrentPage();
  } else if (target.id === 'load-more-btn') {
    state.apiPage++;
    state.displayPage = 1;
    state.isNewSearch = true;
    fetchResults();
  }
});

selectAllCheckbox.addEventListener('change', () => {
  const allItemCheckboxes = document.querySelectorAll('.download-checkbox');
  allItemCheckboxes.forEach(checkbox => {
    checkbox.checked = selectAllCheckbox.checked;
  });
});

downloadCheckedBtn.addEventListener('click', async () => {
  const checkedBoxes = document.querySelectorAll('.download-checkbox:checked');
  if (checkedBoxes.length === 0) {
    alert('Please check the files you want to download.');
    return;
  }

  const originalButtonText = downloadCheckedBtn.textContent;
  downloadCheckedBtn.disabled = true;
  downloadCheckedBtn.textContent = 'Packaging Files...';

  // Kumpulkan URL dan judul ke dalam sebuah array objek
  const papersToDownload = Array.from(checkedBoxes).map(box => {
    return {
      url: box.dataset.url,
      title: box.dataset.title
    };
  });

  try {
    // Kirim daftar objek ke backend
    const response = await fetch(`${API_BASE_URL}/download-zip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ papers: papersToDownload }),
    });

    if (!response.ok) {
      throw new Error('Failed to create ZIP file on the server.');
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = 'scraped_papers.zip';
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);

  } catch (error) {
    console.error('Download error:', error);
    alert('An error occurred while preparing your download.');
  } finally {
    downloadCheckedBtn.disabled = false;
    downloadCheckedBtn.textContent = originalButtonText;
  }
});

resultsContainer.addEventListener('click', (e) => {
  const downloadBtn = e.target.closest('.download-btn');
  if (downloadBtn) {
    e.preventDefault();
    downloadFile(downloadBtn.dataset.url);
  }
});

themeToggle.addEventListener('change', () => {
  const theme = themeToggle.checked ? 'dark' : 'light';
  document.documentElement.setAttribute('data-bs-theme', theme);
  localStorage.setItem('theme', theme);
});

// --- RUN APP ---
initializeTheme();