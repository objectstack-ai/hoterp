// The books in this directory. objectstack.config.ts hands every export of this file to the stack, and a book file this
// index does not export is never loaded. The pages are the files of src/docs, which the build finds by itself.
export { UserManual } from './user-manual.book.js';
