// src/ui.js

import { state } from './state.js';
import { API_BATCH_SIZE, DISPLAY_PAGE_SIZE } from './constants.js';

// Referensi Elemen UI
const resultsContainer = document.getElementById('results-container');
const paginationControls = document.getElementById('pagination-controls');
const submitButton = document.getElementById('submit-button');
const buttonSpinner = document.getElementById('button-spinner');
const buttonText = document.getElementById('button-text');
const downloadCheckedBtn = document.getElementById('download-checked-btn');
const selectAllCheckbox = document.getElementById('select-all-checkbox');

export function renderCurrentPage() {
  const start = (state.displayPage - 1) * DISPLAY_PAGE_SIZE;
  const end = start + DISPLAY_PAGE_SIZE;
  const papersToDisplay = state.results.slice(start, end);

  if (state.results.length === 0 && state.apiPage === 1) {
    resultsContainer.innerHTML = '<p class="text-muted">No files found for your search.</p>';
    downloadCheckedBtn.classList.add('d-none');
    selectAllCheckbox.parentElement.classList.add('d-none');
    return;
  }

  downloadCheckedBtn.classList.remove('d-none');
  selectAllCheckbox.parentElement.classList.remove('d-none');

  const fragment = document.createDocumentFragment();
  papersToDisplay.forEach((paper, index) => {
    const item = document.createElement('div');
    item.className = 'result-item';
    if (state.isNewSearch) {
      item.classList.add('fade-in');
      item.style.animationDelay = `${index * 50}ms`;
    }
    
    // Membersihkan judul untuk atribut HTML agar tidak rusak karena tanda kutip
    const sanitizedTitle = paper.title.replace(/"/g, '&quot;');

    item.innerHTML = `
      <div class="form-check pe-3 pt-1"><input class="form-check-input download-checkbox" type="checkbox" data-url="${paper.pdf_url}" data-title="${sanitizedTitle}"></div>
      <div class="result-content">
          <a href="${paper.pdf_url}" target="_blank" class="result-title text-decoration-none">${paper.title}</a>
          <p class="result-meta mb-1"><strong>Authors:</strong> ${paper.authors}</p>
          <p class="result-meta mb-0"><strong>Date:</strong> ${paper.date}</p>
      </div>
      <div class="result-actions"><button class="btn btn-sm btn-outline-primary download-btn" data-url="${paper.pdf_url}">Download</button></div>
    `;
    fragment.appendChild(item);
  });

  resultsContainer.innerHTML = '';
  resultsContainer.appendChild(fragment);
  displayPagination();
}

export function displayPagination() {
  const totalInternalPages = Math.ceil(state.results.length / DISPLAY_PAGE_SIZE);
  const hasMoreInternal = state.displayPage < totalInternalPages;
  const hasMoreExternal = state.results.length === API_BATCH_SIZE;

  let nextButtonHTML = '';
  if (hasMoreInternal) {
    nextButtonHTML = `<li class="page-item"><a class="page-link" href="#" id="next-page">Next</a></li>`;
  } else if (hasMoreExternal) {
    nextButtonHTML = `<li class="page-item"><a class="page-link" href="#" id="load-more-btn">Load More Results...</a></li>`;
  } else {
    nextButtonHTML = `<li class="page-item disabled"><a class="page-link" href="#">Next</a></li>`;
  }

  paginationControls.innerHTML = `
    <ul class="pagination">
      <li class="page-item ${state.displayPage === 1 ? 'disabled' : ''}"><a class="page-link" href="#" id="prev-page">Previous</a></li>
      <li class="page-item active" aria-current="page"><span class="page-link">${state.displayPage}</span></li>
      ${nextButtonHTML}
    </ul>
  `;
}

export function displayError(message) {
  resultsContainer.innerHTML = `<div class="alert alert-danger">${message}</div>`;
}

export function setLoading(isLoading) {
  state.isLoading = isLoading;
  submitButton.disabled = isLoading;
  buttonSpinner.classList.toggle('d-none', !isLoading);
  buttonText.textContent = isLoading ? 'Searching...' : 'Search';
}

export function downloadFile(url) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = url.split('/').pop() || 'download.pdf';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}