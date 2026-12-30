export const CONFIG = {
  to: "",                              // optional name, e.g. "Rafi". Empty = no name line
  from: "",                            // optional sender name
  headline: "HAPPY NEW YEAR",
  year: "2027",
  wishBn: "নতুন বছরের শুভেচ্ছা",
  wish: "May every loose thread find its place.",
  midnight: "2027-01-01T00:00:00+06:00", // Dhaka midnight
  // a song kept in public/local/ plays on this computer only: that folder is never committed or deployed.
  // For the public site, put a track you have the rights to in public/ and name it here for every mode.
  musicFile: import.meta.env?.DEV ? "/local/song.mp3" : "",
  // the public site streams this track in Spotify's own player; empty = built-in music
  spotifyTrack: "2plbrEY59IikOBgBGLjaoe",
  skyline: "dhaka" as "dhaka" | "generic",
};
