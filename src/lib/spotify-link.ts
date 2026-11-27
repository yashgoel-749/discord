const origin = "https://open.spotify.com";
const playablePath =
  /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(?:embed\/)?(track|playlist|album)\/([a-zA-Z0-9]{22})\/?$/i;

export function parseSpotifyLink(input: string) {
  if (input.length > 2048) return null;
  const text = input.trim();
  const url = URL.canParse(text) ? new URL(text) : null;
  if (url?.protocol !== "https:" || url.origin !== origin || url.username || url.password)
    return null;
  const match = playablePath.exec(url.pathname);
  if (!match) return null;
  const kind = match[1].toLowerCase();
  const path = `/${kind}/${match[2]}`;
  return { kind, href: `${origin}${path}`, embed: `${origin}/embed${path}` };
}
