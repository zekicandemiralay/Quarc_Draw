// Buttons on the canvas itself for what is done to an area of it: Crop, Snip, and an active selection.

import type { Editor } from '../editor/editor';
import { useEditor } from '../editor/editor';
import type { CropTool } from '../tools/cropTool';
import type { SnipTool } from '../tools/snipTool';
import { runCommand } from '../app/commands';
import { Icon } from './icons';

const SELECTORS = ['marquee-rect', 'marquee-ellipse', 'lasso', 'lasso-poly', 'wand', 'select-brush'];

function Act({ icon, label, title, onClick, primary, disabled, wide }: { icon: string; label: string; title?: string; onClick: () => void; primary?: boolean; disabled?: boolean; wide?: boolean }) {
  return (
    <button className={`ca-btn ${primary ? 'primary' : ''} ${wide ? 'wide' : ''}`} title={title ?? label} aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={17} /><span>{label}</span>
    </button>
  );
}

export function CanvasActions({ ed, bare }: { ed: Editor; bare: boolean }) {
  const { toolId, has, snipping, raster } = useEditor(ed, ['tool', 'toolopts', 'selection', 'layers', 'page'], () => ({
    toolId: ed.toolId,
    has: ed.hasSelection,
    snipping: ed.toolId === 'snip' && !!(ed.tool as SnipTool).snipRect,
    raster: ed.layer?.type === 'raster',
  }));
  const stays = <><span className="ca-text">Painting stays inside the selection</span><Act icon="close" label="Deselect" wide onClick={() => runCommand('select.none', ed)} /></>;
  let body: React.ReactNode = null, hint: string | null = null, many = false;

  if (bare) body = has ? stays : null; // full-screen drawing: only the way out of a selection
  else if (toolId === 'crop') {
    const t = ed.tool as CropTool;
    body = (<>
      <span className="ca-text">Drag a side or corner, or draw the part to keep</span>
      <Act icon="check" label="Crop" wide primary onClick={() => t.apply()} />
      <Act icon="close" label="Cancel" wide onClick={() => t.close()} />
    </>);
  } else if (toolId === 'snip') {
    const t = ed.tool as SnipTool;
    if (!snipping) hint = 'Drag over the part you want to copy or save';
    body = (<>
      {snipping && <Act icon="copy" label="Copy" wide primary title="Copy the picture (Ctrl+C)" onClick={() => void t.copy()} />}
      {snipping && <Act icon="download" label="Save" wide title="Save as a PNG picture" onClick={() => void t.save()} />}
      <Act icon="close" label="Close" wide onClick={() => t.close()} />
    </>);
  } else if (has && (SELECTORS.includes(toolId) || toolId === 'move')) {
    many = true;
    body = (<>
      <Act icon="copy" label="Copy" disabled={!raster} onClick={() => runCommand('edit.copy', ed)} />
      <Act icon="snip" label="Cut" disabled={!raster} onClick={() => runCommand('edit.cut', ed)} />
      <Act icon="trash" label="Delete" title="Erase what is selected" disabled={!raster} onClick={() => runCommand('edit.delete', ed)} />
      <Act icon="bucket" label="Fill" title="Fill with the foreground colour" disabled={!raster} onClick={() => runCommand('edit.fill.fg', ed)} />
      <Act icon="layers" label="To layer" title="Copy to a new layer" disabled={!raster} onClick={() => runCommand('layer.viasel', ed)} />
      <Act icon="move" label="Move" title="Move what is selected" disabled={!raster} onClick={() => ed.setTool('move')} />
      <Act icon="crop" label="Crop" title="Crop the page to the selection" onClick={() => runCommand('image.crop', ed)} />
      <Act icon="close" label="Deselect" onClick={() => runCommand('select.none', ed)} />
    </>);
  } else if (SELECTORS.includes(toolId)) hint = 'Drag over an area to select it';
  else if (has) body = stays;

  if (!body && !hint) return null;
  return (
    <div className={`canvas-actions ${bare ? 'bottom' : ''}`}>
      {hint && <div className="ca-hint">{hint}</div>}
      {body && <div className={`ca-bar ${many ? 'many' : ''}`} role="toolbar" aria-label="Area actions">{body}</div>}
    </div>
  );
}
