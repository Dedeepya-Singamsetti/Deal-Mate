import { Api } from '../api.js';
import { initShell, showToast } from '../ui.js';

initShell('contact');

const form = document.getElementById('contact-form');
const submitBtn = document.getElementById('ct-submit');
const resultBox = document.getElementById('ct-result');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  submitBtn.disabled = true;
  submitBtn.textContent = 'Sending...';
  resultBox.style.display = 'none';

  try {
    const res = await Api.contact({
      name: document.getElementById('ct-name').value.trim(),
      email: document.getElementById('ct-email').value.trim(),
      topic: document.getElementById('ct-topic').value,
      message: document.getElementById('ct-message').value.trim(),
    });
    resultBox.textContent = `${res.message} (Ticket #${res.ticket_id})`;
    resultBox.style.display = 'block';
    form.reset();
    showToast('Message sent to DEAL-MATE support!', 'success');
  } catch (err) {
    showToast(err.message || 'Could not submit form', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Send Message →';
  }
});
