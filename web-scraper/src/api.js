import { state } from './state.js';
import { API_BASE_URL } from './constants.js';
import { setLoading, renderCurrentPage, displayError } from './ui.js';

export async function fetchResults() {
  setLoading(true);

  const { keyword, apiPage } = state;
  const website = document.getElementById('website-select').value;

  try {
    const response = await fetch(`${API_BASE_URL}/scrape`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ website, keyword, page: apiPage }),
    });

    const responseData = await response.json();
    if (!response.ok) {
      throw new Error(responseData.error || 'A network error occurred.');
    }

    state.results = responseData;
    renderCurrentPage();
  } catch (error) {
    displayError(error.message);
  } finally {
    setLoading(false);
  }
}