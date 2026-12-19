/**
 * `@rede-social/module-videos/server` — everything the API tier may touch. The app imports THIS, never a file
 * path inside the package (the `exports` map has no `./server/*`). The reader, the availability rechecks and the
 * registration helper live in the kernel (`@rede-social/core/server/youtube/*`); the routes are thin wrappers
 * over them and over `service.ts`.
 */

export { videosRoutes } from './routes';
