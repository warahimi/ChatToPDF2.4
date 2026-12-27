# ChatToPDF 2.4

Save a ChatGPT conversation as a PDF with speaker labels, syntax-highlighted code, diagrams, tables, math and pictures. The ZIP includes a Chrome extension, an offline file and the React, JavaScript and Tailwind CSS source. No server, database, API key or Node installation is required to use the bundled app.

## Updating from a previous version

Turn off the previous ChatToPDF card at `chrome://extensions` and close old ChatToPDF preview tabs. To keep your VS Code edits, extract a new copy separately. For an extension-only update, extract the Chrome ZIP into `Desktop\ChatToPDF\extension-2.4` and select that folder in **Load unpacked**. You can keep the original project in place.

## Diagrams and tables in 2.4

- Keep your preferred Chrome and ChatGPT theme. The converter preserves unfilled SVG lines, clears shadow filters on connectors, and adjusts pale arrows on light paper. Arrowheads and filled shapes keep their geometry. Shadows baked into photos and screenshots remain in the pixels.
- Long tables use slightly less cell padding at the same font size. Ordinary rows stay together and standard Markdown tables repeat the headings across page breaks. An individual row taller than a page can continue on the next page. Nested tables, merged cells and unusually tall rows can limit repetition of headings.
- Export again from the original conversation to apply these changes. Use **Download PDF** or **Print / Save as PDF** from the formatted preview. **Print original chat** uses the live page and Chrome’s own pagination.

ChatToPDF scrolls through the selected conversation. When the usual speaker labels fail, a second pass looks for visible text, code, tables and diagrams after each unanswered prompt. It can read replies rendered in open web components. The preview flags inferred replies for review. Check the counts, first and last exchange, and code blocks before downloading.

If the page reader still finds a question without its answer, **Complete your chat** offers ways to fill the gap or print the original. Start from the actual conversation. A PDF containing only a question cannot supply the missing answer.

## Put Convert chat to PDF in ChatGPT

1. For the full project, right-click the ZIP and choose **Extract All**. Set your **Desktop** as the destination. The ZIP contains a folder named `ChatToPDF`. If you have made changes to an older copy, keep a backup or extract into a separate folder.
2. In Chrome, open `chrome://extensions`. Turn on **Developer mode** and choose **Load unpacked**. Select `Desktop\ChatToPDF\extension` for the full project or `Desktop\ChatToPDF\extension-2.4` for the Chrome ZIP. This is the folder containing `manifest.json`. Chrome uses files from this folder, so keep it in place.
3. Refresh the ChatGPT tab in your usual signed-in Chrome profile. Open a conversation and wait for the latest answer to finish. Expand any sections you want to include.
4. Click **Convert chat to PDF**. The green button sits on the right just below the header. In narrow windows, look toward the lower right. You can also use the **ChatToPDF** item in Chrome's Extensions menu.
5. Leave the original tab open while it scrolls. You can click **Stop** to cancel. The reader returns to your previous position. Check the counts for your messages and ChatGPT replies, the first and last exchange, diagrams and page breaks. Keep **Your messages** and **Render diagrams** on.
6. Choose **Download PDF** once to save the whole conversation as a single file. Chrome uses the document title as the filename. It saves to the configured download folder or asks for a destination.

## Check an installed copy

1. Open `chrome://extensions` and confirm the green icon and version **2.4.0**. Open **Details** and allow **Site access** for `https://chatgpt.com`. Use the same Chrome profile as your conversation.
2. Reload the conversation with Ctrl+Shift+R. If the button is still missing, use the Chrome toolbar **Extensions** menu and click **ChatToPDF**. This asks Chrome to reconnect the page and opens the conversation preview. On other sites it opens **Paste chat**.
3. Choose **How to use** → **Check setup** in the preview. The check looks for an open ChatGPT tab and tests SVG and Mermaid with two local sample drawings. It never requests any messages. The import dialog also has a **Check setup** button.
4. For chat pages that permit only click-to-run access, activate the extension from the Chrome toolbar on that page. Automatic page buttons and URL import work best with ongoing access to chatgpt.com.

The extension declares site access only for chatgpt.com. It uses Chrome's scripting API to attach its button to existing chat tabs. Temporary active-tab access lets a toolbar click repair a missing page connection. The script checks the ChatGPT origin before doing any work.

## Import a chat by URL

From the extension preview, select **Chat link**. Paste a link such as `https://chatgpt.com/c/…` or `https://chatgpt.com/share/…` and click **Import from link**. You can also open the extension from Chrome's Extensions menu on another site. A tab will open for the selected chat. Allow the chat to load and keep the tab open while the reader collects the conversation. The preview opens when the reader finishes. If sign-in takes longer, use the button on the conversation page.

Use the Chrome profile that already has access to the conversation. You do not need to publish your private chat or provide a password to ChatToPDF. The extension ignores URL query parameters and fragments and accepts only supported HTTPS links on chatgpt.com.

## Paste or open a file without installing the extension

Double-click **ChatToPDF.html** in the extracted folder. Use **Import chat** and choose **Paste chat** or **Open file**. You can also drag a file into the preview. The standalone file can open a ChatGPT link in a new browser tab. Reading that tab automatically requires the extension.

| Input | What to expect |
| --- | --- |
| ChatGPT ZIP or conversations JSON | Select a conversation by title. Use **Switch chat** to choose another. The importer follows the selected branch when recorded. This is useful for long conversations with unloaded messages. |
| Markdown, plain text or clipboard | Speaker labels, headings, lists, links, tables, inline and fenced code, math, Mermaid and complete SVGs. Text without speaker labels becomes one ChatGPT reply. |
| HTML | Formatted turns, inline SVG, embedded raster images, code and supported older exports with embedded conversation data. |
| SVG file | Open a diagram by itself or insert it inside a conversation using **Edit chat** and **Add image**. |
| PNG, JPEG, WebP or GIF | Paste a picture or use **Add image** at the insertion point. A PDF contains a static image. |

### Try pasting this example

~~~~markdown
You:
What happens to a message if processing fails?

ChatGPT:
The worker processes each message. It retries temporary failures and sends repeated failures to a dead-letter queue.

```mermaid
flowchart TD
  Queue --> Worker
  Worker -->|Done| Delete
  Worker -->|Retry| Queue
  Queue -->|Retry limit| DLQ
```

```java
public record OrderCreated(long orderId, String customerId) {}
```

| Queue | Purpose |
| --- | --- |
| Main queue | Deliver new messages |
| Dead-letter queue | Hold repeated failures for review |
~~~~

Use a language after the opening backticks for highlighting. Use `mermaid` for diagram source. A complete SVG drawing can appear in a code block or on its own lines. Use `$...$` or `\(...\)` for inline math and `$$...$$` or `\[...\]` for a separate formula.

## When a figure or message is missing

- **Paste missing reply** keeps the prompts and existing replies. Copy the answer under the matching question in ChatGPT and paste it into the box. For multiple gaps, use **Next missing reply** until the last one. Choose **Preview chat**. The app retains the original order and blocks the PDF while a missing reply is empty.
- **Print original chat** opens Chrome's print dialog on the original tab. Choose **Save as PDF**, review the pages and select **Save**. The converter applies print styles to the loaded conversation, hides controls and restores the page after printing. This option also appears under the arrow beside **Download PDF** for a conversation captured from Chrome. The result can include only content loaded by the page. Verify the first and last replies, especially if the page removes old messages as you scroll. Preview edits apply only to the formatted PDF.
- If ChatGPT is still loading, wait and use **Retry conversation**. The reader checks for missing answers, unloaded numbered turns and gaps. If the page exposes no numbering or placeholders, it cannot detect an exchange that was never loaded. Verify the message counts in the preview.
- Only the branch you have selected on the page is included. If the conversation is very long, some messages never load or the scan times out, choose **Import chat** → **Open file** and select a ChatGPT data export ZIP or conversations JSON. Select the conversation by title. The export file is processed locally.
- If a drawing appears as text, check **Render diagrams**. In **Edit chat**, confirm that the SVG includes both `<svg ...>` and `</svg>`, or that the Mermaid source is complete. Unsupported or invalid markup falls back to source with a warning. Ordinary snippets retain their code format.
- The extension can capture inline SVG, readable canvases and loaded pictures. Protected cross-origin images, frames, some embedded tools and interactive widgets can be inaccessible. If the clipboard also omitted the picture, insert a saved image or screenshot via **Edit chat** → **Add image**.
- Only static SVG elements and selected drawing attributes are kept. Some custom styles or labels may look different. ChatToPDF reflows content for a paper page and excludes the ChatGPT controls and sidebar.
- If the button is missing, follow **Check an installed copy** above. If ChatGPT changes its page structure, paste the chat or import an export file.

## Saving and privacy

- **Download PDF** creates high-resolution page images with a searchable text layer and web links. Diagram labels remain graphical. Text extraction can vary for formulas, emoji and some writing systems.
- For native text and vector printing, open the arrow next to **Download PDF**, choose **Print / Save as PDF**, and select **Save as PDF**. Match the page size, enable background graphics and turn off browser headers and footers.
- ChatToPDF formats and exports locally. The extension runs on chatgpt.com and reads the selected conversation when you request a conversion. Opening a URL loads ChatGPT in Chrome as usual. The converter has no external processing service and requests no cookie, history or clipboard permissions.
- Close the preview tab to clear the in-memory chat and edits. PDFs remain on your computer. Remote image links in pasted or imported text are skipped. The ZIP importer can match local raster attachments by asset ID.
- ZIP files are limited to 900 MB and extracted conversation data to 300 MB. For larger archives, extract a numbered conversations JSON file. Local raster images are limited to 15 MB each and archived images to 50 MB per conversation. Very long chats can exhaust browser memory.

## Keyboard shortcuts

| Windows or Linux | macOS | Action |
| --- | --- | --- |
| Ctrl+V | ⌘V | Paste a conversation into the workspace |
| Ctrl+O | ⌘O | Open the import dialog |
| Ctrl+Enter | ⌘Enter | Apply pasted or edited text |
| Ctrl+S | ⌘S | Download PDF |
| Ctrl+P | ⌘P | Open the print dialog |
| Esc | Esc | Close a dialog |

## Develop locally

Use Node.js 22.12 or newer with npm. This PowerShell example locates your Desktop even when OneDrive redirects it.

```powershell
Set-Location (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ChatToPDF')
npm ci
npm run dev
```

Open the local URL printed by Vite. For the extension, edit the source under `browser` and `src`, run `npm run build` and reload the unpacked extension. Chrome continues to run the folder you loaded. `npm run dev` starts the standalone interface, while `npm run build` updates the generated `extension` folder. After rebuilding, reload the extension and the ChatGPT tab. Installing dependencies and downloading Chromium require network access.

| Command | Purpose |
| --- | --- |
| `npm test` | Run parser, diagram and pagination checks. |
| `npm run build` | Regenerate `ChatToPDF.html`, `dist`, `extension` and third-party notices. |
| `npx playwright install chromium` | Install Chromium for browser tests. |
| `npm run test:browser` | Test the built offline app, page breaks, rendering, print layout, image insertion, ZIP import and PDF downloads. |
| `npm run test:extension` | Launch the unpacked extension with full Chromium in a temporary profile. Test conversation capture, delayed replies, repeated prompts, 24 messages mounted in small groups, incomplete exports, retry, link import and PDF downloads on local test pages. |
| `npm run test:clipboard` | Test ten diagram import formats and a copied conversation in the extension interface under its declared content security policy and in the portable app. Set `VITE_TEST_URL` to the local development URL to compare all three. |
| `npm run test:bridge` | Run the extension tests in Chromium with simulated tab and messaging APIs. |
| `npm run format` | Format source, configuration and tests. |

Run the build before browser tests. The layout tests check SVG pixels and arrowheads, a 42-row table in a dark source tab, all four page sizes and a table starting on page 25. The recovery tests exercise untagged answers, missing replies, formatted paste, and Chrome print styles. The simulated connection uses a test print event and saves a Chromium PDF to inspect print layout. Screenshots and test PDFs go to `test-output`. Set `CHROMIUM_PATH` to choose an existing executable. Both extension tests use a local test page and require no ChatGPT account.

## Source map

| Files | Responsibility |
| --- | --- |
| `browser/manifest.json`, `browser/background.js`, `browser/capture.js` | Chrome integration, page button, message content and figures |
| `browser/history.js`, `src/turns.js` | Conversation scrolling, message recognition, ordering, counts and completeness checks |
| `browser/visible.js`, `browser/print.js` | Recover visible answer blocks and print the original tab |
| `src/Recovery.jsx` | Restore individual replies and access other import options |
| `src/live.js` | Link validation, tab messaging and import warnings |
| `src/main.jsx`, `src/Settings.jsx`, `src/Dialogs.jsx` | Preview, settings, import, editing and export controls |
| `src/conversation.js`, `src/imports.js`, `src/images.js` | Message parsing, archive selection, HTML conversion and local images |
| `src/diagrams.js`, `src/arrows.js`, `src/render.js` | SVG handling, Markdown, Highlight.js, Mermaid and KaTeX |
| `src/pagination.js`, `src/export.js` | Page measurement, break selection, PDF generation and print |
| `src/document.css`, `src/ui.css` | Document and Tailwind interface styles |
| `scripts/distribute.mjs` | Bundle the page reader, then prepare the portable file, extension and dependency notices |

Bundled libraries and fonts have their own licenses in `THIRD-PARTY-NOTICES.md`.
