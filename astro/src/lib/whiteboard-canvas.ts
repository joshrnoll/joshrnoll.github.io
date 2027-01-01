import { createElement, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
import './whiteboard-canvas.css';

type Image = { scene: string; png: string };

export async function mountCanvas(container: HTMLElement, scene: string, onChange: (scene: string) => void) {
  Object.assign(window, {
    EXCALIDRAW_ASSET_PATH: import.meta.env.DEV
      ? '/node_modules/@excalidraw/excalidraw/dist/prod/'
      : '/admin/',
  });
  const { Excalidraw, serializeAsJSON, hashElementsVersion, exportToCanvas } =
    await import('@excalidraw/excalidraw');
  const initialData = scene ? { ...JSON.parse(scene), scrollToContent: true } : undefined;
  const root = createRoot(container);
  let api: ExcalidrawImperativeAPI;
  function snapshot() {
    const { viewBackgroundColor } = api.getAppState();
    return serializeAsJSON(api.getSceneElements(), { viewBackgroundColor }, api.getFiles(), 'local');
  }

  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  function subscribe(notify: () => void) {
    dark.addEventListener('change', notify);
    return () => dark.removeEventListener('change', notify);
  }

  await new Promise<void>((ready) => {
    let previous: string | undefined;
    function Drawing() {
      const isDark = useSyncExternalStore(subscribe, () => dark.matches);
      return createElement(Excalidraw, {
        theme: isDark ? 'dark' : 'light',
        initialData,
        autoFocus: true,
        validateEmbeddable: false,
        handleKeyboardGlobally: false,
        UIOptions: { canvasActions: { saveAsImage: false, saveToActiveFile: false, export: false } },
        excalidrawAPI: (instance) => {
          api = instance;
        },
        onChange(elements, state, files) {
          const key = [
            hashElementsVersion(elements),
            state.viewBackgroundColor,
            Object.keys(files).join(),
          ].join('/');
          if (previous === key) return;
          if (previous === undefined) ready();
          else onChange(snapshot());
          previous = key;
        },
      });
    }
    root.render(createElement(Drawing));
  });

  function exportPNG(): Promise<Image | null> {
    const scene = snapshot();
    const elements = api.getSceneElements();
    if (!elements.length) throw new Error('Draw something before exporting.');
    const files = api.getFiles();
    const ids = api.getAppState().selectedElementIds;
    const selection = elements.filter(
      (el) =>
        ids[el.id] ||
        (el.frameId && ids[el.frameId]) ||
        (el.type === 'text' && el.containerId && ids[el.containerId]),
    );
    const frames = elements.filter((el) => el.type === 'frame');
    const dialog = document.createElement('dialog');
    dialog.className = 'whiteboard-preview';
    dialog.setAttribute('aria-label', 'Export PNG');
    dialog.innerHTML = `
      <h2>Export PNG</h2>
      <label>Area<select name="area"></select></label>
      <label>Longest side<select name="size">
        <option value="4096">Up to 4096 px</option><option value="3072">Up to 3072 px</option>
        <option value="2048">Up to 2048 px</option><option value="1600">Up to 1600 px</option>
        <option value="1024">Up to 1024 px</option><option value="640">Up to 640 px</option>
      </select></label>
      <label><input type="checkbox"> Transparent background</label>
      <div class="png-preview"></div>
      <output aria-live="polite"></output>
      <footer><button type="button">Cancel</button><button type="button" disabled>Use PNG</button></footer>`;
    const [area, size] = dialog.querySelectorAll('select');
    const transparent = dialog.querySelector('input')!;
    const preview = dialog.querySelector('.png-preview')!;
    const output = dialog.querySelector('output')!;
    const [cancel, accept] = dialog.querySelectorAll('button');
    area.add(new Option('Entire board', 'all'));
    if (selection.length) area.add(new Option('Selection', 'selection', false, true));
    frames.forEach((frame, i) =>
      area.add(
        new Option(
          frame.name || 'Frame ' + (i + 1),
          frame.id,
          false,
          !!ids[frame.id] && Object.keys(ids).length === 1,
        ),
      ),
    );

    let result: Image | null = null;
    let renderId = 0;
    async function render() {
      const id = ++renderId;
      accept.disabled = true;
      preview.replaceChildren();
      output.value = 'Rendering…';
      try {
        const canvas = await exportToCanvas({
          elements: area.value === 'selection' ? selection : elements,
          exportingFrame: frames.find((frame) => frame.id === area.value),
          appState: {
            exportBackground: !transparent.checked,
            viewBackgroundColor: '#ffffff',
            exportWithDarkMode: false,
          },
          files,
          maxWidthOrHeight: Number(size.value),
        });
        if (id !== renderId || !dialog.open) return;
        const png = canvas.toDataURL('image/png').split(',')[1];
        if (!png) throw new Error('Could not render this area. Try a smaller size.');
        preview.replaceChildren(canvas);
        const bytes = Math.floor((png.replace(/=+$/, '').length * 3) / 4);
        output.value = `${canvas.width} × ${canvas.height} px · ${Math.ceil(bytes / 1024).toLocaleString()} KB`;
        if (bytes > 5 * 1024 * 1024) {
          output.value += ' · Over 5 MB. Choose a smaller size or crop again.';
          return;
        }
        result = { scene, png };
        accept.disabled = false;
      } catch (e) {
        if (id === renderId) output.value = e instanceof Error ? e.message : String(e);
      }
    }
    return new Promise((resolve) => {
      cancel.onclick = () => dialog.close();
      accept.onclick = () => dialog.close('accept');
      dialog.onclose = () => {
        dialog.remove();
        resolve(dialog.returnValue === 'accept' ? result : null);
      };
      dialog.onchange = render;
      document.body.append(dialog);
      dialog.showModal();
      void render();
    });
  }

  return { snapshot, exportPNG, destroy: () => root.unmount() };
}
