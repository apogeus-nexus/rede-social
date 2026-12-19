# API Coverage — Phase 12.12 external integrations (YouTube)

> Full coverage by default. Opt-outs are explicit, reasoned decisions. One section per external
> surface; each surface starts from its own full-coverage baseline. Capability surfaces are taken
> from `12.12-RESEARCH.md` "YouTube Integration Findings" and from the plans that integrate them
> (`12.12-03-PLAN.md` server reads, `12.12-09-PLAN.md` the embedded player, `12.12-15-PLAN.md` the
> Reels stage). The product decision that frames every row is D-988: the administrator pastes ONE
> public video link and the app reads only what a link carries, with no Google key, no account
> connection and no channel reading.

## YouTube oEmbed endpoint — server (`12.12-03-PLAN.md`, `packages/core/server/youtube/oembed.ts`)

The reader is the only code that calls the endpoint. The host is a constant, the URL is built from
the canonical watch address of an id that passed the id pattern, the request is `GET` with no
redirect followed, a 4 second timeout and a 64 KiB body cap.

| capability | decision | reason |
|---|---|---|
| oEmbed read of a video (`GET /oembed`) | INTEGRATE | `format=json` plus the canonical watch URL of the id; VID-09 reads the title and VID-11 reads the status to set or clear the unavailable flag (D-1000) |
| oEmbed status mapping (`outcomeOfStatus`) | INTEGRATE | 200 ok, 401 embedding off, 404 and 400 not found, else could not read; only an authoritative answer changes the stored flag |
| oEmbed `title` and `author_name` fields | INTEGRATE | the title pre-fills the import form and the channel name is shown to the administrator only; both are parsed by a schema that ignores every other key |
| oEmbed `html` field | OPT-OUT | never used: it is third-party markup and the player is built by the app from a validated id (an injection path otherwise); a unit test proves the key is dropped |
| oEmbed thumbnail and provider fields | OPT-OUT | not needed: the cover address is built from the validated id on the fixed image host, so a third-party address is never stored or rendered |
| oEmbed `maxwidth` and `maxheight` parameters | OPT-OUT | not needed: the app draws its own frame at its own size and never uses the returned embed markup |

## YouTube Shorts address probe — server (`12.12-03-PLAN.md`, `packages/core/server/youtube/shorts.ts`)

| capability | decision | reason |
|---|---|---|
| `HEAD /shorts/{id}` probe | INTEGRATE | 200 means a Short, a redirect to the watch address a long video (D-990); no redirect followed, 3 s timeout, `Location` read as text only; the admin confirms the kind |
| Reading a watch page body to detect a Short | OPT-OUT | explicitly out of scope: scraping a page is brittle and a consent page would be misread; an unreadable probe answers "long, no suggestion" instead |

## YouTube embedded player — web (`12.12-09-PLAN.md`, `apps/web/components/videos/YouTubePlayer.tsx`)

The player is the privacy-enhanced embed on `youtube-nocookie.com`, built by one pure function from
an id that passed the id pattern. The IFrame Player API script is loaded lazily, by this module only,
from one constant source, and only the official API object talks to the frame.

| capability | decision | reason |
|---|---|---|
| Iframe embed on `youtube-nocookie.com/embed/{id}` | INTEGRATE | carries `enablejsapi=1`, `playsinline=1`, `rel=0` and the page `origin`; VID-28: the one way the product plays a video from the client's channel; the CSP `frame-src` already admits the host |
| IFrame Player API script load (`iframe_api`) | INTEGRATE | needed to learn that a video cannot play (the error callback) and to mute and start the Reels page; a failed load degrades to a plain playing iframe |
| IFrame API `onError` callback | INTEGRATE | codes 100, 101, 150 unavailable, 5 retry, 2 invalid (VID-28, D-1000); the server re-reads oEmbed itself and never trusts the report |
| IFrame API `onReady` callback | INTEGRATE | the Reels stage mutes and starts the video on this event; the lesson, live and event players use it to attach their controller once |
| IFrame API `onStateChange` callback | INTEGRATE | used by the Reels stage ONLY, to keep the cover until the player reports PLAYING (plan 15, D-1002); it is NOT used for lesson progress or completion, which is the member's own button (D-993) |
| IFrame API `mute`, `unMute`, `playVideo`, `pauseVideo` and `destroy` | INTEGRATE | the controller that the Reels stage and the one-iframe-at-a-time rule need; every method is called inside a try block and never throws |
| IFrame API `seekTo`, `getCurrentTime`, `getDuration`, `getPlayerState` | OPT-OUT | not needed (D-993): a lesson is completed by the member's button, never by watching, so no resume position or watched fraction is read |
| IFrame API `setVolume`, `setPlaybackRate`, `setPlaybackQuality` | OPT-OUT | not needed: the viewer uses YouTube's own controls inside the frame and the product draws nothing over the frame (D-1002) |
| Player parameters `controls=0`, `disablekb`, `fs=0`, `iv_load_policy` | OPT-OUT | explicitly out of scope: hiding or reducing YouTube's own controls conflicts with its embedding rules and with D-1002 (nothing in front of the frame, the native controls stay) |
| Autoplay with sound | OPT-OUT | not available to a page by browser policy and not wanted: the Reels stage starts muted and the viewer unmutes with the page's own sound button |
| Loop parameters (`loop=1` with `playlist=` the same id) | INTEGRATE | the Reels stage repeats a Short the way a hosted reel repeats; no other surface loops |

## YouTube image host — web (`12.12-02-PLAN.md`, `12.12-09-PLAN.md`, `apps/web/lib/csp.ts`)

| capability | decision | reason |
|---|---|---|
| Cover image from `i.ytimg.com/vi/{id}` in two fixed sizes | INTEGRATE | VID-12: the only cover source, built from the validated id by one builder; the CSP `img-src` gains exactly this host |
| Other cover hosts, animated previews and cover sizes | OPT-OUT | not needed: two fixed sizes cover every surface, and a third-party address is never stored or rendered |

## YouTube Data API v3 — not integrated (D-988)

| capability | decision | reason |
|---|---|---|
| Data API `videos.list` | OPT-OUT | needs a Google API key and quota per project; the administrator pastes one link and types the description, so the key is not needed (D-988) |
| Data API `search.list` and `channels.list` | OPT-OUT | explicitly out of scope: channel browsing is deferred, the product imports one pasted link at a time |
| Data API `playlists.list` and `playlistItems.list` | OPT-OUT | explicitly out of scope: deferred, paste-a-link import only |
| `captions.*` (subtitles and transcripts) | OPT-OUT | not needed: no requirement names captions for this phase |
| OAuth to the client's Google account | OPT-OUT | explicitly out of scope: no account is connected, the product reads only what a public link carries and never uploads to YouTube |
| Data API `liveBroadcasts.*` and `liveStreams.*` | OPT-OUT | not needed: the product's lives are its own module, and a YouTube video here is only a link to a recording or a clip |
| `subscriptions.*`, `comments.*` and `commentThreads.*` | OPT-OUT | explicitly out of scope: the product has its own comments and shows no YouTube social data |
| YouTube webhooks and push notifications (PubSubHubbub) | OPT-OUT | not needed: availability is re-read on demand, at import, at edit and at the first player error, so no scheduled job and no subscription exist (D-1000) |
