/// <reference types="vite/client" />
// Fixed at build time. A URL or request header cannot change which site is built.
export const staging = import.meta.env.MODE === 'staging'
