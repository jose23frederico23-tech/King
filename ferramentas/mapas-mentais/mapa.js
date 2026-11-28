const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@12.4.0/dist/mermaid.esm.min.mjs';
const API_URL = '/api/study/mindmap';
const SVG_NS = 'http://www.w3.org/2000/svg';

const form = document.getElementById('mindmapForm');
const topicInput = document.getElementById('topic');
const generateButton = document.getElementById('generateButton');
const formMessage = document.getElementById('formMessage');
const mapResult = document.getElementById('mapResult');
const mapTitle = document.getElementById('mapTitle');
const mapMessage = document.getElementById('mapMessage');
const mapStage = document.getElementById('mapStage');
const mapCanvas = document.getElementById('mapCanvas');

let currentMap = null;
let zoom = 1;
let panX = 0;
let panY = 0;
let dragState = null;

const mermaidPromise = import(MERMAID_URL).then(({ default: mermaid }) => {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    theme: 'base',
    themeVariables: {
      background: '#f5f8fc',
      primaryColor: '#e8f1fb',
      primaryTextColor: '#1c2b3a',
      primaryBorderColor: '#6488ad',
      lineColor: '#7892ac',
      secondaryColor: '#eaf6ef',
      tertiaryColor: '#fff5db',
      fontFamily: 'Inter, system-ui, sans-serif'
    },
    mindmap: { padding: 24 }
  });
  return mermaid;
});

function showFormMessage(message) {
  formMessage.textContent = message;
}

function showMapMessage(message) {
  mapMessage.textContent = message;
}

function safeMermaidLabel(value) {
  const label = String(value)
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!label || !/[\p{L}\p{N}]/u.test(label)) {
    throw new Error('Um dos conceitos gerados não pode ser representado no mapa. Gera novamente.');
  }
  return label;
}

function createDiagram(data) {
  const lines = [`mindmap\n  root((${safeMermaidLabel(data.title)}))`];
  function appendNodes(nodes, indentation) {
    for (const node of nodes) {
      lines.push(`${' '.repeat(indentation)}${safeMermaidLabel(node.title)}`);
      if (node.children?.length) appendNodes(node.children, indentation + 2);
    }
  }
  appendNodes(data.branches, 4);
  return lines.join('\n');
}

function updateTransform() {
  mapCanvas.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
}

async function renderMindmap(data) {
  const mermaid = await mermaidPromise;
  const { svg, bindFunctions } = await mermaid.render(`king-mindmap-${Date.now()}`, createDiagram(data));
  mapCanvas.replaceChildren();
  mapCanvas.insertAdjacentHTML('afterbegin', svg);
  bindFunctions?.(mapCanvas);
  currentMap = data;
  mapTitle.textContent = data.title;
  mapResult.hidden = false;
  zoom = 1;
  panX = 0;
  panY = 0;
  updateTransform();
  showMapMessage('');
}

function flattenMap(data) {
  const lines = [data.title];
  function append(nodes, depth) {
    for (const node of nodes) {
      lines.push(`${'  '.repeat(depth)}- ${node.title}`);
      if (node.children?.length) append(node.children, depth + 1);
    }
  }
  append(data.branches, 1);
  return lines.join('\n');
}

function currentSvg() {
  const svg = mapCanvas.querySelector('svg');
  if (!svg) throw new Error('Não há um mapa disponível para exportar.');
  return svg;
}

function createSvgBlob() {
  const svg = currentSvg().cloneNode(true);
  const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number);
  const bounds = currentSvg().getBoundingClientRect();
  const width = Math.ceil(viewBox[2] || bounds.width);
  const height = Math.ceil(viewBox[3] || bounds.height);
  if (!width || !height) throw new Error('Não foi possível determinar o tamanho do mapa.');

  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.style.maxWidth = 'none';
  const background = document.createElementNS(SVG_NS, 'rect');
  background.setAttribute('x', '0');
  background.setAttribute('y', '0');
  background.setAttribute('width', String(width));
  background.setAttribute('height', String(height));
  background.setAttribute('fill', '#f5f8fc');
  svg.insertBefore(background, svg.firstChild);

  const blob = new Blob([new XMLSerializer().serializeToString(svg)], {
    type: 'image/svg+xml;charset=utf-8'
  });
  return { blob, width, height };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportPng() {
  const { blob, width, height } = createSvgBlob();
  const imageUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('O navegador não conseguiu preparar o mapa para PNG.'));
      image.src = imageUrl;
    });

    const ratio = Math.min(2, 4096 / width, 4096 / height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível criar a imagem PNG.');
    context.fillStyle = '#f5f8fc';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const png = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Não foi possível exportar o mapa como PNG.'));
      }, 'image/png');
    });
    downloadBlob(png, 'mapa-mental.png');
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showFormMessage('');
  showMapMessage('');

  const payload = {
    topic: topicInput.value.trim(),
    sourceText: document.getElementById('sourceText').value,
    depth: document.getElementById('depth').value,
    complexity: document.getElementById('complexity').value,
    academicLevel: document.getElementById('academicLevel').value.trim()
  };

  generateButton.disabled = true;
  generateButton.textContent = 'A preparar o mapa…';
  try {
    await mermaidPromise;
    const response = await window.KingAuth.apiFetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Não foi possível gerar o mapa mental.');
    await renderMindmap(result.data);
  } catch (error) {
    showFormMessage(error.message || 'Não foi possível gerar o mapa mental. Tenta novamente.');
  } finally {
    generateButton.disabled = false;
    generateButton.textContent = 'Gerar mapa mental';
  }
});

document.querySelector('.suggested-topics').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-topic]');
  if (!button) return;
  topicInput.value = button.dataset.topic;
  topicInput.focus();
});

document.getElementById('backTools').addEventListener('click', () => {
  window.parent?.postMessage({ type: 'king-mindmap-back' }, window.location.origin);
});

document.getElementById('copyMap').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(flattenMap(currentMap));
    showMapMessage('Estrutura copiada.');
  } catch {
    showMapMessage('Não foi possível copiar. Verifica as permissões da área de transferência.');
  }
});

document.getElementById('zoomIn').addEventListener('click', () => {
  zoom = Math.min(2.5, zoom + 0.15);
  updateTransform();
});

document.getElementById('zoomOut').addEventListener('click', () => {
  zoom = Math.max(0.5, zoom - 0.15);
  updateTransform();
});

document.getElementById('resetView').addEventListener('click', () => {
  zoom = 1;
  panX = 0;
  panY = 0;
  updateTransform();
});

document.getElementById('downloadSvg').addEventListener('click', () => {
  try {
    downloadBlob(createSvgBlob().blob, 'mapa-mental.svg');
    showMapMessage('Ficheiro SVG exportado.');
  } catch (error) {
    showMapMessage(error.message);
  }
});

document.getElementById('downloadPng').addEventListener('click', async () => {
  try {
    await exportPng();
    showMapMessage('Ficheiro PNG exportado.');
  } catch (error) {
    showMapMessage(error.message || 'Não foi possível exportar o mapa.');
  }
});

document.getElementById('generateAgain').addEventListener('click', () => {
  mapResult.hidden = true;
  showFormMessage('');
  topicInput.focus();
});

document.getElementById('clearMap').addEventListener('click', () => {
  form.reset();
  currentMap = null;
  mapCanvas.replaceChildren();
  mapResult.hidden = true;
  showFormMessage('');
  showMapMessage('');
  topicInput.focus();
});

mapStage.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('svg')) return;
  dragState = { x: event.clientX - panX, y: event.clientY - panY, pointerId: event.pointerId };
  mapStage.classList.add('is-dragging');
  mapStage.setPointerCapture(event.pointerId);
});

mapStage.addEventListener('pointermove', (event) => {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  panX = event.clientX - dragState.x;
  panY = event.clientY - dragState.y;
  updateTransform();
});

function finishDragging(event) {
  if (!dragState || dragState.pointerId !== event.pointerId) return;
  dragState = null;
  mapStage.classList.remove('is-dragging');
}

mapStage.addEventListener('pointerup', finishDragging);
mapStage.addEventListener('pointercancel', finishDragging);
mapStage.addEventListener('wheel', (event) => {
  if (!currentMap) return;
  event.preventDefault();
  zoom = Math.min(2.5, Math.max(0.5, zoom + (event.deltaY < 0 ? 0.1 : -0.1)));
  updateTransform();
}, { passive: false });
