// Deployment settings. The leaderboard is the Vercel function in api/scores.js, backed by Upstash Redis
// (see the README). The path is relative so the game also works from a sub-folder.
export const LEADERBOARD = {
  api: 'api/scores',
};
export const GAME_VERSION = '1.1.0';
