"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ExternalLink, Music2, Square } from "lucide-react";
import { parseSpotifyLink } from "@/lib/spotify-link";

export function VoiceMusic() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [selection, setSelection] = useState<ReturnType<typeof parseSpotifyLink>>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const link = parseSpotifyLink(draft);
    if (!link) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setInvalid(false);
    setDraft(link.href);
    setSelection(link);
  }

  return (
    <section className="voice-music" aria-label="Voice room music">
      <button
        type="button"
        className="voice-music-toggle"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => {
          if (open) setSelection(null);
          setOpen(!open);
        }}
      >
        <Music2 size={16} aria-hidden="true" />
        <span>Spotify</span>
        <span className="voice-music-badge">Only you</span>
        <ChevronDown size={16} className="voice-music-chevron" aria-hidden="true" />
      </button>
      <div id={`${id}-panel`} className="voice-music-panel" hidden={!open}>
        <form onSubmit={load} noValidate>
          <label htmlFor={`${id}-link`}>Spotify song, album, or playlist link</label>
          <p id={`${id}-help`}>
            In Spotify, choose Share → Copy link. A friend's playlist works if you can open it in
            Spotify.
          </p>
          <div className="voice-music-fields">
            <input
              ref={input}
              id={`${id}-link`}
              type="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={2048}
              placeholder="https://open.spotify.com/…"
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-help ${id}-error` : `${id}-help`}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setInvalid(false);
              }}
            />
            <button className="primary-button" type="submit">
              {selection ? "Change music" : "Load player"}
            </button>
          </div>
          {invalid && (
            <p id={`${id}-error`} className="voice-music-error" role="alert">
              Paste a song, album, or playlist link from open.spotify.com.
            </p>
          )}
        </form>
        <p className="voice-music-disclosure">
          Music plays only for you. Loading the player connects to Spotify, which may set cookies
          and offer previews instead of full songs.{" "}
          <a href="https://www.spotify.com/legal/privacy-policy/" target="_blank" rel="noreferrer">
            Spotify privacy policy
          </a>
        </p>
        {selection && (
          <>
            <div className="voice-music-actions">
              <button
                type="button"
                className="voice-music-stop"
                onClick={() => {
                  setSelection(null);
                  input.current?.focus();
                }}
              >
                <Square size={14} aria-hidden="true" /> Stop music
              </button>
              <a href={selection.href} target="_blank" rel="noreferrer">
                Open in Spotify <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
            <iframe
              key={selection.embed}
              title={`Spotify ${selection.kind} player`}
              src={selection.embed}
              height={selection.kind === "track" ? 152 : 352}
              allow="encrypted-media; fullscreen; picture-in-picture"
              referrerPolicy="no-referrer"
            />
          </>
        )}
      </div>
    </section>
  );
}
