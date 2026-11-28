const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_REFERENCE_CHARS = 12000;

export function bindReferenceFileUpload({ inputId, textareaId, statusId }) {
  const fileInput = document.getElementById(inputId);
  const referenceText = document.getElementById(textareaId);
  const status = document.getElementById(statusId);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    status.dataset.state = '';
    if (file.size > MAX_FILE_BYTES) {
      status.dataset.state = 'error';
      status.textContent = 'O ficheiro excede o limite de 4 MB.';
      fileInput.value = '';
      return;
    }

    fileInput.disabled = true;
    status.textContent = `A extrair texto de ${file.name}…`;
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await window.KingAuth.apiFetch('/api/study/upload', {
        method: 'POST',
        body: formData
      });
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error('O servidor devolveu uma resposta inválida.');
      }
      if (!response.ok) throw new Error(result.error || 'Não foi possível ler o ficheiro.');

      const existingText = referenceText.value.trim();
      const separator = existingText ? '\n\n' : '';
      const combinedText = `${existingText}${separator}${result.data.text}`;
      if (combinedText.length > Math.min(referenceText.maxLength || MAX_REFERENCE_CHARS, MAX_REFERENCE_CHARS)) {
        throw new Error('O texto extraído ultrapassa o limite de 12 000 caracteres. Apaga parte do texto de referência e tenta novamente.');
      }

      referenceText.value = combinedText;
      referenceText.dispatchEvent(new Event('input', { bubbles: true }));
      status.textContent = result.data.truncated
        ? `Texto extraído de ${result.data.filename}; foi limitado aos primeiros 12 000 caracteres. Revê o texto antes de gerar.`
        : `Texto extraído de ${result.data.filename}. Revê o texto antes de gerar.`;
    } catch (error) {
      status.dataset.state = 'error';
      status.textContent = error.message || 'Não foi possível ler o ficheiro.';
    } finally {
      fileInput.disabled = false;
      fileInput.value = '';
    }
  });
}
