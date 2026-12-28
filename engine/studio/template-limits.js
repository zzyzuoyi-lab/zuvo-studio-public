// .ztemplate is a UTF-8 JSON envelope. Video payloads are Base64, so the
// entire file including text, artwork and posters is the final authority.
export const MIB = 1024 * 1024;
export const TEMPLATE_BYTES = 100 * MIB;
export const MOVIE_BYTES = Math.floor(TEMPLATE_BYTES / 4) * 3;
export const IMAGE_BYTES = 8 * MIB;
export const TEMPLATE_TOO_LARGE = '模板超过 100 MiB 上限';
