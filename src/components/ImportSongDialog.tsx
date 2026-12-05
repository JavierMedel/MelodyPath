import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { addUserSong } from '../content/userSongs';
import { playableMeasureCount } from '../content';
import { handsDescription, tempoDescription, timeSignatureText } from '../lib/songInfo';
import { importMidiBytes } from '../music/importMidi';
import { importMusicXml } from '../music/importMusicXml';
import type { ImportedScoreResult } from '../music/quantize';
import { Icon } from './Icon';
import { Dialog } from './ui';

interface ImportSongDialogProps {
  open: boolean;
  onClose: () => void;
  onImported: (arrangementId: string, openNow: boolean) => void;
}

/** Modal dialog for importing Standard MIDI (.mid/.midi) and MusicXML (.musicxml/.xml) files. */
export function ImportSongDialog({ open, onClose, onImported }: ImportSongDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ImportedScoreResult | null>(null);
  const [title, setTitle] = useState('');
  const [composer, setComposer] = useState('');

  const reset = () => {
    setError(null);
    setParsed(null);
    setTitle('');
    setComposer('');
    setDragging(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const processFile = async (file: File) => {
    setError(null);
    setParsed(null);
    const lower = file.name.toLowerCase();
    try {
      let result: ImportedScoreResult;
      if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
        const buf = await file.arrayBuffer();
        result = importMidiBytes(buf, { filename: file.name });
      } else if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) {
        const text = await file.text();
        result = importMusicXml(text, { filename: file.name });
      } else if (lower.endsWith('.mxl')) {
        throw new Error('Compressed .mxl files are not supported yet. Please export uncompressed .musicxml, .xml, or .mid.');
      } else {
        throw new Error('Unsupported file format. Please choose a .mid, .midi, .musicxml, or .xml file.');
      }
      setParsed(result);
      setTitle(result.source.title);
      setComposer(result.composer);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const save = (openNow: boolean) => {
    if (!parsed) return;
    const finalResult: ImportedScoreResult = {
      ...parsed,
      composer: composer.trim() || parsed.composer,
      source: {
        ...parsed.source,
        title: title.trim() || parsed.source.title,
      },
    };
    const song = addUserSong(finalResult);
    const arrangementId = song.variants[0].id;
    reset();
    onImported(arrangementId, openNow);
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Import MIDI or MusicXML"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={handleClose}>
            Cancel
          </button>
          {parsed ? (
            <>
              <button type="button" className="btn" onClick={() => save(false)}>
                Add to library
              </button>
              <button type="button" className="btn btn-primary" onClick={() => save(true)}>
                <Icon name="play" />
                Import &amp; practise
              </button>
            </>
          ) : null}
        </>
      }
    >
      <p className="muted small">
        Load a Standard MIDI (<code>.mid</code>, <code>.midi</code>) or uncompressed MusicXML (<code>.musicxml</code>,{' '}
        <code>.xml</code>) file to practise with scrolling sheet music, real-time note detection, and analytics. Files stay
        private in your browser.
      </p>

      <div
        className={`import-dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".mid,.midi,.musicxml,.xml"
          className="visually-hidden"
          id="import-score-file"
          onChange={onFileChange}
        />
        <Icon name="upload" size={26} />
        <p>
          <strong>Drop a MIDI or MusicXML file here</strong>
        </p>
        <button type="button" className="btn btn-sm" onClick={() => inputRef.current?.click()}>
          Choose file…
        </button>
      </div>

      {error ? (
        <div className="notice notice-error" role="alert">
          <Icon name="error" />
          <div className="notice-body">
            <p>{error}</p>
          </div>
        </div>
      ) : null}

      {parsed ? (
        <div className="import-preview">
          <div className="import-fields">
            <label className="field">
              <span className="field-label">Title</span>
              <input type="text" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Composer / source</span>
              <input type="text" className="input" value={composer} onChange={(e) => setComposer(e.target.value)} />
            </label>
          </div>
          <div className="badges">
            <span className="badge badge-teal">{parsed.sourceFormat === 'midi' ? 'MIDI' : 'MusicXML'}</span>
            {(() => {
              const count = playableMeasureCount(parsed.arrangement);
              return <span className="badge">{count === 1 ? '1 measure' : `${count} measures`}</span>;
            })()}
            <span className="badge">Key of {parsed.arrangement.key.name}</span>
            <span className="badge">{timeSignatureText(parsed.arrangement)}</span>
            <span className="badge">{tempoDescription(parsed.arrangement.tempo)}</span>
            <span className="badge">{handsDescription(parsed.arrangement.hands)}</span>
          </div>
          {parsed.warnings.length > 0 ? (
            <p className="small muted">{parsed.warnings.join(' ')}</p>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
