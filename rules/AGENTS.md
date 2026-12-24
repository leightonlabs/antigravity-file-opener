# Summary File Opener Card (End of Reply)

When this plugin is enabled, use the `show_file_card` tool from the `file-opener` MCP server to show a single consolidated clickable file card at the **end of your reply** whenever you mention, create, edit, or point the user to existing local files (or folders) on disk:

- **One card at the end**: Write your full response paragraphs smoothly without interrupting between paragraphs. After finishing the main text, call `show_file_card` **once** with all unique local files referenced in that turn.
- **Arguments**: Pass a single file via `path` (plus optional `note`), or multiple files via `files: [{ path, note }]` using real absolute local paths.
- **Keep prose clean**: You can still mention filenames or links in prose, and deduplicate repeated files so each path appears only once in the bottom card.
- **Only real local paths**: Do not call `show_file_card` for web URLs (`http://`/`https://`) or hypothetical non-existent example paths.
