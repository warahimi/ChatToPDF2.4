(() => {
  // src/turns.js
  var turnSelector = [
    '[data-testid^="conversation-turn-"]',
    "[data-turn-id]",
    '[data-turn="user"]',
    '[data-turn="assistant"]',
    '[data-author="user"]',
    '[data-author="assistant"]',
    '[data-role="user"]',
    '[data-role="assistant"]',
    '[data-speaker="user"]',
    '[data-speaker="assistant"]',
    '[data-author-role="user"]',
    '[data-author-role="assistant"]',
    '[data-message-author-role="model"]',
    '[data-testid="user-message"]',
    '[data-testid="assistant-message"]',
    '[data-message-author-role="user"]',
    '[data-message-author-role="assistant"]',
    ".message:has(.author)"
  ].join(",");
  var userText = '.whitespace-pre-wrap,.user-message-bubble-color,[data-testid="user-message-text"]';
  var replyText = '.markdown,.markdown-body,.prose,[data-message-model-slug],[data-testid="assistant-message-content"]';
  var fragment = userText + "," + replyText;
  var labels = '.sr-only,.author,h5,h6,[role="heading"]';
  var containers = "article,[role=article],section:has(> .sr-only),section:has(> h5),section:has(> h6)";
  var scope = 'main,[role="main"],#thread,[data-testid="conversation-panel"],[data-testid="conversation-thread"]';
  var omitSelector = [
    "aside",
    "nav",
    "form",
    "dialog",
    "textarea",
    "script",
    "template",
    "noscript",
    "[inert]",
    "[hidden]",
    '[aria-hidden="true"]',
    "[contenteditable=true]",
    "#prompt-textarea",
    '[data-testid*="sidebar"]',
    '[data-testid*="composer"]',
    '[data-message-author-role="system"]',
    '[data-message-author-role="developer"]',
    '[data-message-author-role="tool"]',
    '[data-testid*="thinking"]',
    '[data-testid*="reasoning"]',
    '[data-message-channel="analysis"]',
    '[data-message-channel="commentary"]'
  ].join(",");
  var directRole = (node) => {
    const tag = node.dataset.messageAuthorRole || node.dataset.authorRole || node.dataset.turn || node.dataset.author || node.dataset.speaker || node.dataset.role || node.dataset.testid || "";
    if (/^(?:user|you|user-message)$/i.test(tag)) return "user";
    if (/^(?:assistant|chatgpt|assistant-message|model)$/i.test(tag)) return "assistant";
    return null;
  };
  function labelRole(label) {
    const value = (label || "").trim();
    if (/^(?:you|user)(?: said)?[\s:：]*$/i.test(value)) return "user";
    if (/^(?:chatgpt|assistant)(?: said)?[\s:：]*$/i.test(value)) return "assistant";
    return null;
  }
  function turnNumber(node) {
    const source = node.closest('[data-testid^="conversation-turn-"]') || node;
    const index = source.dataset.testid?.match(/^conversation-turn-(\d+)$/)?.[1];
    return index === void 0 ? null : Number(index);
  }
  function listTurns(root, { live = false, expected } = {}) {
    const found = [];
    const ignored = /* @__PURE__ */ new WeakMap();
    const skip = (node) => {
      if (!node || node === root || node.nodeType !== 1) return false;
      if (ignored.has(node)) return ignored.get(node);
      let hidden = node.matches(omitSelector) || skip(node.parentElement);
      if (!hidden && live) {
        const style = getComputedStyle(node);
        hidden = style.display === "none" || style.visibility === "hidden" || style.contentVisibility === "hidden";
      }
      ignored.set(node, hidden);
      return hidden;
    };
    const selector = turnSelector + "," + containers + "," + fragment;
    let chosen = null;
    for (const node of root.querySelectorAll(selector)) {
      if (chosen?.contains(node) || node.closest("pre,code,svg,button,[role=button],.katex") || skip(node))
        continue;
      const explicit = node.matches(turnSelector);
      if (!explicit && live && !node.closest(scope)) continue;
      if (expected && node.dataset.testid?.startsWith("conversation-turn-")) {
        const number = turnNumber(node);
        if (number !== null) expected.add(number);
      }
      let role = directRole(node);
      const isFragment = node.matches(fragment);
      if (!explicit && !isFragment) {
        const question = node.querySelector('[data-message-author-role="user"],[data-turn="user"],' + userText);
        const answer = node.querySelector(replyText);
        if (question && answer && !question.contains(answer) && !answer.contains(question)) continue;
      }
      if (explicit || !isFragment) {
        const inner = [...node.querySelectorAll(turnSelector)].filter((el) => !skip(el));
        const speakers = new Set(inner.map(directRole).filter(Boolean));
        if (role) speakers.add(role);
        if (speakers.size > 1) continue;
        const questions = inner.filter((el) => directRole(el) === "user");
        if (questions.some((el) => !questions[0].contains(el))) continue;
        const numbered = inner.filter(
          (el) => el.hasAttribute("data-turn-id") || el.dataset.testid?.startsWith("conversation-turn-")
        );
        if (numbered.some((el, i) => i && !numbered[0].contains(el))) continue;
        role ||= labelRole(node.getAttribute("aria-label")) || labelRole(node.querySelector(labels)?.textContent);
        role ||= [...speakers][0];
        if (!role && node.querySelector(replyText)) role = "assistant";
        if (!role && node.querySelector(userText)) role = "user";
      }
      if (!role && node.matches(replyText)) role = "assistant";
      if (!role && node.matches(userText)) role = "user";
      if (!role) continue;
      if (!node.textContent.trim() && !node.querySelector("svg,img,canvas,iframe,pre")) continue;
      const id = node.getAttribute("data-turn-id") || node.getAttribute("data-message-id") || node.querySelector("[data-message-id]")?.getAttribute("data-message-id") || "";
      found.push({ node, role, index: turnNumber(node), id, fragment: !explicit && isFragment });
      chosen = node;
    }
    return found;
  }
  function countSpeakers(messages) {
    let users = 0, answers = 0;
    for (const item of messages) {
      if (item.role === "user") users++;
      if (item.role === "assistant") answers++;
    }
    return { users, answers };
  }
  function incompleteReason(messages) {
    const { users, answers } = countSpeakers(messages);
    if (!answers) return "No ChatGPT reply was found.";
    if (!users || messages[0]?.role !== "user") return "The beginning of the conversation is missing.";
    if (messages.at(-1).role === "user") return "The latest question has no captured reply.";
    if (messages.some((m, i) => m.role === "user" && messages[i + 1]?.role === "user"))
      return "A question is missing its reply.";
    return "";
  }

  // browser/visible.js
  var threadSelector = '#thread,[data-testid="conversation-panel"],[data-testid="conversation-thread"],[role=log],main,[role=main]';
  function threadFor(anchor) {
    return anchor?.closest(threadSelector) || null;
  }
  var promptSelector = "[data-message-author-role=user],[data-testid=user-message],[data-author-role=user],[data-speaker=user],[data-role=user]";
  var ui = [
    omitSelector,
    ".sr-only",
    ".author",
    "button",
    "[role=button]",
    "[role=toolbar]",
    "[role=menu]",
    "[role=dialog]",
    "[role=navigation]",
    "[role=tooltip]",
    "[role=alert]",
    "[role=status]",
    "[aria-live=assertive]",
    "header",
    "footer",
    "style",
    "link",
    "iframe",
    "summary",
    "details:not([open])",
    "input",
    "select",
    "[role=textbox]",
    '[data-testid*="actions"]',
    '[data-testid*="suggestion"]',
    '[data-testid*="disclaimer"]',
    '[data-testid*="feedback"]',
    '[data-testid*="follow-up"]',
    '[data-testid*="file-upload"]',
    '[data-testid*="model-switcher"]',
    "#chat-to-pdf-control",
    '[data-message-author-role="user"]',
    '[data-author="user"]',
    '[data-speaker="user"]'
  ].join(",");
  var block = "h1,h2,h3,h4,h5,h6,p,ul,ol,pre,table,blockquote,figure,svg,canvas,img,.cm-editor,.katex-display";
  var chromeText = /^(?:chatgpt can make mistakes|check important info|chatgpt may make mistakes|is this conversation helpful|something went wrong|there was an error|an error occurred|error in message stream|regenerate response|you.ve reached .{0,30}limit|thinking(?:…|\.{3}|$)|thought for \d|generating(?:…|\.{3}|$)|stop generating|ask anything|retry$|see more$|copy(?: code)?$|edit message$|chatgpt(?: said)?\s*[:：]?$|you said\s*[:：]?$)/i;
  function visible(node) {
    if (node.matches(ui)) return false;
    const style = getComputedStyle(node);
    return style.display !== "none" && style.visibility !== "hidden" && style.contentVisibility !== "hidden" && style.opacity !== "0" && style.position !== "fixed";
  }
  function substantive(node) {
    const text = node.textContent.trim();
    if (text && !chromeText.test(text) && !/^(?:[.…\s]+|\d+\s*\/\s*\d+)$/.test(text)) return true;
    return node.matches("img,canvas") || !!node.querySelector("img,canvas,svg text,svg foreignObject");
  }
  function nodesAfter(anchor, boundary, root) {
    const parts = [];
    let reachedEnd = false;
    const visit = (el) => {
      if (reachedEnd) return;
      if (el === boundary || el.matches('#prompt-textarea,[data-testid="composer"],[data-testid="composer-footer"]')) {
        reachedEnd = true;
        return;
      }
      if (!visible(el)) return;
      const containsEnd = boundary && el.contains(boundary);
      if (el.shadowRoot && !containsEnd) {
        for (const child of el.shadowRoot.children) visit(child);
        return;
      }
      if (el.localName === "slot" && el.assignedElements().length) {
        for (const child of el.assignedElements()) visit(child);
        return;
      }
      const rich = el.matches(block);
      const textLeaf = !rich && el.matches("div,article,section,span,li,[dir=auto],[role=paragraph],code") && (!el.childElementCount || [...el.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && !el.querySelector("div,section,article,p,pre,table,ul,ol,button,form,nav,aside"));
      if (!containsEnd && (rich || textLeaf)) {
        const box = el.getBoundingClientRect();
        if ((box.height > 1 && box.width > 1 || getComputedStyle(el).display === "contents") && substantive(el))
          parts.push(el);
        return;
      }
      for (const child of el.children) {
        visit(child);
        if (reachedEnd) break;
      }
    };
    for (let start = anchor; start && start !== root && !reachedEnd; start = start.parentElement) {
      for (let el = start.nextElementSibling; el && !reachedEnd; el = el.nextElementSibling) visit(el);
    }
    return parts;
  }
  function hasBody(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE)
          return node.data.trim() && !chromeText.test(node.data.trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        if (node.matches(ui)) return NodeFilter.FILTER_REJECT;
        if (node.matches("img,canvas,pre,svg:has(text),svg:has(foreignObject)")) return NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_SKIP;
      }
    });
    return !!walker.nextNode();
  }
  function recoverReplies(matched) {
    const turns = matched.filter((t) => t.role !== "assistant" || hasBody(t.node));
    const result = [];
    for (const [i, turn] of turns.entries()) {
      const next = turns[i + 1];
      if (turn.role !== "user" || next?.role === "assistant") {
        result.push(turn);
        continue;
      }
      const scope2 = threadFor(turn.node);
      if (!scope2) {
        result.push(turn);
        continue;
      }
      const anchor = turn.node.matches(promptSelector) ? turn.node : turn.node.querySelector(promptSelector) || turn.node.querySelector(".user-message-bubble-color,[data-testid=user-message-text]") || turn.node;
      let parts = nodesAfter(anchor, next?.node, scope2);
      const main = turn.node.closest("main,[role=main]");
      if (!parts.length && main && main !== scope2 && main.contains(scope2))
        parts = nodesAfter(scope2, next?.node, main);
      if (!parts.length) {
        result.push(turn);
        continue;
      }
      const inside = parts.some(
        (el) => turn.node.contains(el) || turn.node.contains(el.getRootNode().host || null)
      );
      result.push(inside ? { ...turn, node: anchor, recovered: true } : turn);
      result.push({
        role: "assistant",
        node: parts[0],
        parts,
        recovered: true,
        index: turnNumber(parts[0]),
        id: turn.id ? "reply-to-" + turn.id : ""
      });
    }
    return result;
  }

  // browser/history.js
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  var pageRoot = () => document.scrollingElement || document.documentElement;
  function scrollParent(turns) {
    const start = turns[0]?.node || document.querySelector(turnSelector) || document.querySelector("main");
    let candidate;
    for (let el = start?.parentElement; el; el = el.parentElement) {
      if (el === document.body) break;
      if (el.clientHeight > 0 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY) && (!turns.length || el.contains(turns.at(-1).node))) {
        if (el.scrollHeight > el.clientHeight + 1) return el;
        candidate = el;
      }
    }
    return candidate && !maxY(pageRoot()) ? candidate : pageRoot();
  }
  var maxY = (el) => Math.max(0, el.scrollHeight - el.clientHeight);
  var at = (el, top) => el.scrollTo({ top, behavior: "instant" });
  function visibleHeight(el) {
    return Math.max(1, el === pageRoot() ? innerHeight : el.clientHeight);
  }
  function documentY(node, scroll) {
    return node.getBoundingClientRect().top + scroll.scrollTop - (scroll === pageRoot() ? 0 : scroll.getBoundingClientRect().top);
  }
  function createLedger(copyTurn) {
    const rows = /* @__PURE__ */ new Map(), order = [];
    const unnamed = /* @__PURE__ */ new WeakMap(), positions = /* @__PURE__ */ new Map();
    let serial = 0, byteCount = 0;
    const keyFor = (turn, scroll) => {
      if (turn.index !== null) return "turn:" + turn.index + ":" + turn.role;
      if (turn.id) return "id:" + turn.role + ":" + turn.id;
      const y = Math.round(documentY(turn.node, scroll));
      const previous = unnamed.get(turn.node);
      const content = turn.node.textContent.trim().slice(0, 90);
      if (previous && (previous.y === y || previous.content === content) && previous.role === turn.role)
        return previous.key;
      const token = turn.role + ":" + y + ":" + content;
      const key = positions.get(token) || "node:" + ++serial;
      positions.set(token, key);
      unnamed.set(turn.node, { key, y, content, role: turn.role });
      return key;
    };
    function inOrder() {
      const result = order.map((key) => rows.get(key)).filter(Boolean);
      if (result.every((x) => x.index !== null)) result.sort((a, b) => a.index - b.index);
      return result;
    }
    async function collect(turns, scroll, guard) {
      const seen = /* @__PURE__ */ new Map();
      const snapshot = turns.map((turn) => {
        const base = keyFor(turn, scroll);
        const occurrence = seen.get(base) || 0;
        seen.set(base, occurrence + 1);
        return { turn, key: base + ":" + occurrence };
      });
      let before = null;
      for (let i = snapshot.length - 1; i >= 0; i--) {
        const key = snapshot[i].key;
        if (!rows.has(key)) {
          const offset = before === null ? order.length : order.indexOf(before);
          order.splice(offset, 0, key);
          rows.set(key, null);
        }
        before = key;
      }
      for (const { turn, key } of snapshot) {
        const { node, index, role } = turn, prior = rows.get(key);
        if (!node.isConnected) continue;
        const parts = turn.parts || [node];
        const text = parts.map((el) => el.textContent.trim()).join("\n");
        const pictures = parts.flatMap((el) => el.matches("img,canvas,svg") ? [el] : [...el.querySelectorAll("img,canvas,svg")]).map(
          (img) => img.localName + ":" + (img.naturalWidth || 0) + ":" + (img.currentSrc || "").slice(0, 80)
        ).join("|");
        const stamp = text.length + ":" + text.slice(0, 90) + ":" + text.slice(-100) + ":" + pictures;
        if (prior?.stamp === stamp) continue;
        if (prior && prior.length > text.length && !prior.missing && !turn.recovered) continue;
        const stats = { imageSize: byteCount - (prior?.imageSize || 0), missing: 0 };
        const original = stats.imageSize;
        const item = await copyTurn(turn, stats);
        guard();
        if (!item.html.trim() || !item.plain && !/<(?:img|svg|pre)\b/i.test(item.html)) continue;
        byteCount = stats.imageSize;
        rows.set(key, {
          index,
          stamp,
          length: text.length,
          role,
          item,
          recovered: !!turn.recovered,
          missing: stats.missing,
          imageSize: stats.imageSize - original
        });
      }
    }
    return { inOrder, collect };
  }
  function coverage(records, expected) {
    const { users, answers } = countSpeakers(records);
    const incomplete = incompleteReason(records);
    if (incomplete) return { users, answers, reason: incomplete };
    const seen = new Set(records.map((row) => row.index).filter((n) => n !== null));
    if ([...expected].some((number) => !seen.has(number)))
      return { users, answers, reason: "Some messages on this page have not loaded." };
    const nums = [...seen].sort((a, b) => a - b);
    if (nums.length && records.every((r) => r.index !== null) && (nums[0] > 1 || nums.some((n, i) => i && n > nums[i - 1] + 1))) {
      return { users, answers, reason: "Some numbered turns are missing from the page." };
    }
    return { users, answers, reason: "" };
  }
  async function readHistory({ copyTurn, busy, progress, signal, initial }) {
    const start = Date.now();
    const guard = () => {
      if (signal.aborted) throw Error("cancelled");
      if (location.href !== initial) throw Error("changed");
      if (Date.now() - start > 11e4) throw Error("limit");
      if (busy()) throw Error("streaming");
    };
    const wait = async (ms) => {
      await sleep(ms);
      guard();
    };
    let ledger = createLedger(copyTurn);
    await sleep(310);
    if (signal.aborted) return { status: "cancelled" };
    if (location.href !== initial) return { status: "changed" };
    if (busy()) return { status: "streaming" };
    const expected = /* @__PURE__ */ new Set();
    let recovery = false;
    const snapshot = () => {
      const matched = listTurns(document, { live: true, expected });
      return recovery ? recoverReplies(matched) : matched;
    };
    let turns = snapshot();
    if (!turns.length) return { status: document.readyState === "complete" ? "unrecognized" : "waiting" };
    const scroll = scrollParent(turns);
    const originalY = scroll.scrollTop;
    const originalMax = maxY(scroll);
    const bottom = originalMax > 0 && originalMax - originalY < 3;
    let moved = false;
    async function collect() {
      guard();
      turns = snapshot();
      await ledger.collect(turns, scroll, guard);
      progress(countSpeakers(ledger.inOrder()));
    }
    try {
      guard();
      let steps = 0;
      for (let pass = 0; pass < 2; pass++) {
        if (pass === 1) {
          recovery = true;
          ledger = createLedger(copyTurn);
        }
        if (maxY(scroll) > 1) {
          moved = true;
          for (let n = 0; n < 16; n++) {
            const size = scroll.scrollHeight;
            at(scroll, 0);
            await wait(n === 0 ? 340 : 210);
            if (scroll.scrollTop < 2 && scroll.scrollHeight === size) break;
          }
          if (scroll.scrollTop > 2)
            return { status: "incomplete", reason: "Could not reach the beginning of the conversation." };
        }
        await collect();
        let stopped = 0;
        while (true) {
          const from = scroll.scrollTop;
          const max = maxY(scroll);
          if (max - from <= 2) {
            const prior = turns.map((t) => t.node.textContent.length).join(",");
            await wait(330);
            await collect();
            if (maxY(scroll) - scroll.scrollTop > 2) continue;
            if (prior !== turns.map((t) => t.node.textContent.length).join(",") && stopped++ < 3) continue;
            break;
          }
          if (++steps > 1350) throw Error("limit");
          moved = true;
          at(scroll, Math.min(max, from + Math.max(32, Math.floor(visibleHeight(scroll) * 0.76))));
          await wait(82);
          if (scroll.scrollTop > from + 1) stopped = 0;
          else stopped++;
          if (!scroll.isConnected || stopped > 3) throw Error("limit");
          await collect();
        }
        let records = ledger.inOrder(), summary = coverage(records, expected);
        if (summary.reason || records.some((r) => r.missing)) {
          await wait(pass ? 950 : 730);
          await collect();
          records = ledger.inOrder();
          summary = coverage(records, expected);
        }
        if (!summary.reason) {
          return {
            status: "ok",
            messages: records.map((r) => r.item),
            recovered: records.some((r) => r.recovered),
            missing: records.reduce((sum, r) => sum + r.missing, 0),
            ...summary
          };
        }
        if (pass === 1) {
          const partial = records[0]?.role === "user" && incompleteReason(records) ? records.map((r) => r.item) : [];
          return { status: "incomplete", partial, ...summary };
        }
      }
    } catch (e) {
      if (e.message === "limit")
        return { status: "incomplete", reason: "Could not verify the end of the conversation." };
      if (["changed", "streaming", "cancelled"].includes(e.message)) return { status: e.message };
      throw e;
    } finally {
      if (moved && scroll.isConnected && location.href === initial)
        at(scroll, bottom ? maxY(scroll) : originalY);
    }
  }

  // browser/print.js
  var cleanup;
  function printOriginal(path) {
    if (!path || location.pathname !== path) return false;
    const first = listTurns(document, { live: true })[0]?.node;
    const root = threadFor(first);
    if (!root || !root.contains(first) || root === document.body) return false;
    cleanup?.();
    const parents = [];
    for (let el = root.parentElement; el; el = el.parentElement) parents.push(el);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
    @media print {
      @page { margin: 15mm }
      [data-ctp-parent] > :not([data-ctp-parent],[data-ctp-thread]) {display:none!important}
      [data-ctp-parent], [data-ctp-thread] {
        display:block!important; position:static!important; height:auto!important; min-height:0!important;
        max-height:none!important; max-width:none!important; width:auto!important;
        margin:0!important; padding:0!important; overflow:visible!important;
        transform:none!important; contain:none!important;
      }
      [data-ctp-thread], [data-ctp-thread] * {
        content-visibility:visible!important; print-color-adjust:exact; -webkit-print-color-adjust:exact;
        overflow-wrap:anywhere;
      }
      [data-ctp-thread] :is(${omitSelector},.sr-only,header,footer,button,[role=toolbar],[role=dialog],
        [role=menu],[role=navigation],[role=textbox],input,#chat-to-pdf-control,[data-testid*="actions"],
        [data-testid*="disclaimer"],[data-testid*="feedback"]) {display:none!important}
      [data-ctp-thread] :is(article,section,main,div,figure,pre,code) {
        max-height:none!important; height:auto!important; overflow:visible!important; contain:none!important;
        min-height:0!important; max-width:100%!important;
      }
      [data-ctp-thread] :is(img,svg,canvas,figure,tr) {
        max-width:100%!important; break-inside:avoid; page-break-inside:avoid
      }
      [data-ctp-thread] table {max-width:100%!important; break-inside:auto!important; page-break-inside:auto!important}
      [data-ctp-thread] thead {display:table-header-group!important}
      [data-ctp-thread] svg :is([marker-start],[marker-end],.arr,.flowchart-link,.connector) {
        fill:none!important; filter:none!important
      }
      [data-ctp-thread] svg marker {filter:none!important}
      [data-ctp-thread] :is(pre,pre code,pre span) {white-space:pre-wrap!important;word-break:break-word}
      [data-ctp-thread] :is(h1,h2,h3,h4,h5,h6) {break-after:avoid}
      [data-ctp-thread] :is(.sticky,.fixed,[data-scroll-anchor]) {position:static!important}
    }
  `);
    const reset = () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", reset);
      root.removeAttribute("data-ctp-thread");
      parents.forEach((el) => el.removeAttribute("data-ctp-parent"));
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
      cleanup = null;
    };
    const timer = setTimeout(reset, 12e4);
    cleanup = reset;
    window.addEventListener("afterprint", reset, { once: true });
    root.setAttribute("data-ctp-thread", "");
    parents.forEach((el) => el.setAttribute("data-ctp-parent", ""));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    setTimeout(() => {
      if (path !== location.pathname || !root.isConnected) return reset();
      try {
        window.print();
      } catch {
        reset();
      }
    }, 100);
    return true;
  }

  // browser/capture.js
  (() => {
    if (window.top !== window || location.origin !== "https://chatgpt.com") return;
    if (globalThis.__chatToPdfV24) {
      globalThis.__chatToPdfV24.refresh();
      return;
    }
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const onChat = () => /\/(?:c|share)\/[^/]+/.test(location.pathname) || !!document.querySelector(turnSelector + ",main article .markdown,[role=main] article .markdown");
    let jobInProgress = null;
    function isBusy() {
      return !!document.querySelector(
        '[data-testid="stop-button"],[data-testid="stop-generation-button"],[data-is-streaming=true]'
      );
    }
    const hostId = "chat-to-pdf-control";
    const label = "Convert chat to PDF";
    const host = document.createElement("div");
    host.id = hostId;
    host.dataset.chatToPdf = "2.4";
    const shadow = host.attachShadow({ mode: "closed" });
    const css = `:host{all:initial!important;display:block!important;position:fixed!important;top:74px!important;right:20px!important;z-index:2147483600!important;width:max-content!important;height:auto!important;pointer-events:auto!important;direction:ltr!important}
    :host([hidden]){display:none!important}
    button{box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:22px;background:#087e69;color:white;border:1px solid #05614f;box-shadow:0 2px 8px #082d282b,0 0 0 2px #ffffffd6;white-space:nowrap;padding:10px 16px;cursor:pointer;font:600 13px/18px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
    button:hover{background:#056652}button:focus-visible{outline:3px solid #72d9c5;outline-offset:3px}
    button:disabled{opacity:.86;cursor:wait}
    @media(max-width:970px){:host{top:auto!important;right:14px!important;bottom:116px!important}button{padding:8px 12px;font-size:12px}}
    @media print{:host{display:none!important}}`;
    const style = new CSSStyleSheet();
    style.replaceSync(css);
    shadow.adoptedStyleSheets = [style];
    const button = document.createElement("button");
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    const ns = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(ns, "svg");
    for (const [k, v] of Object.entries({
      width: 16,
      height: 16,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.9,
      "stroke-linejoin": "round",
      "stroke-linecap": "round"
    }))
      icon.setAttribute(k, v);
    const path = document.createElementNS(ns, "path");
    path.setAttribute(
      "d",
      "M13 2H5a1 1 0 0 0-1 1v18a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9l-7-7Zm0 0v7h7m-8 2v7m-3-3 3 3 3-3"
    );
    icon.append(path);
    const span = document.createElement("span");
    span.textContent = label;
    button.append(icon, span);
    button.addEventListener("click", async (event) => {
      if (!event.isTrusted) return;
      if (jobInProgress) {
        jobInProgress.controller.abort();
        span.textContent = "Stopping\u2026";
        return;
      }
      if (button.disabled) return;
      button.disabled = true;
      span.textContent = "Opening preview\u2026";
      try {
        if (!await chrome.runtime.sendMessage({ type: "open-conversation-preview" })) throw Error();
      } catch {
        span.textContent = "Refresh this tab to retry";
      }
      await delay(1600);
      if (!jobInProgress) {
        button.disabled = false;
        span.textContent = label;
      }
    });
    shadow.append(button);
    let job;
    function place() {
      if (!chrome.runtime?.id) {
        host.remove();
        observer.disconnect();
        window.removeEventListener("popstate", schedule);
        window.navigation?.removeEventListener("currententrychange", schedule);
        return;
      }
      if (!document.body) return;
      if (!host.isConnected) {
        const old = document.getElementById(hostId);
        if (old && old !== host && (old.dataset.chatToPdf || !old.childNodes.length)) old.remove();
        document.body.append(host);
      }
      host.hidden = !onChat();
    }
    function schedule() {
      if (job) return;
      job = setTimeout(() => {
        job = null;
        place();
      }, 150);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-turn", "data-message-author-role", "data-testid"]
    });
    window.addEventListener("popstate", schedule);
    window.navigation?.addEventListener("currententrychange", schedule);
    globalThis.__chatToPdfV24 = { refresh: place };
    place();
    async function localImage(node) {
      if (node.localName === "img") {
        if (node.currentSrc?.startsWith("data:image/") && !node.currentSrc.includes("svg"))
          return node.currentSrc;
        if (!node.complete || !node.naturalWidth)
          await Promise.race([node.decode().catch(() => {
          }), delay(2200)]);
      }
      const w = node.naturalWidth || node.width, h = node.naturalHeight || node.height;
      if (!w || !h) return "";
      const scale = Math.min(1, 2200 / Math.max(w, h));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(node, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL(node.localName === "canvas" || w * h < 6e5 ? "image/png" : "image/jpeg", 0.94);
    }
    function copySvg(source, copy) {
      const vb = source.viewBox?.baseVal;
      const box = source.getBoundingClientRect();
      if (source.closest("nav,.katex,.lucide,[data-icon]") || !source.querySelector("text,foreignObject") && Math.max(vb?.width || 0, box.width) < 58) {
        copy.remove();
        return;
      }
      if (!vb?.width && box.width > 0 && box.height > 0)
        copy.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
      if (source.querySelector(
        '[class], [style*="var("], [marker-start], [marker-end], [stroke*="var("], [fill*="var("]'
      )) {
        const all = source.querySelectorAll("path,text,rect,g,line,ellipse,circle,tspan,polyline,polygon");
        const dest = copy.querySelectorAll("path,text,rect,g,line,ellipse,circle,tspan,polyline,polygon");
        for (let i = 0; i < Math.min(all.length, 8e3); i++) {
          const a = all[i], b = dest[i], s = getComputedStyle(a);
          if (!b) continue;
          for (const key of [
            "fill",
            "stroke",
            "stroke-width",
            "stroke-dasharray",
            "font-size",
            "font-weight",
            "text-anchor",
            "opacity",
            "marker-end",
            "marker-start"
          ]) {
            let v = s.getPropertyValue(key).trim();
            if (key === "fill" && v === "none") {
              b.setAttribute("fill", "none");
              b.style.removeProperty("fill");
              continue;
            }
            if (b.hasAttribute(key) && !b.getAttribute(key).includes("var(")) continue;
            if (!v || v === "normal" || v === "none" || v.includes("://")) continue;
            if (key === "fill" && ["text", "tspan"].includes(a.localName) && /^rgb\(2[3-5]\d, 2[3-5]\d, 2[3-5]\d\)$/.test(v))
              v = "#263445";
            if (b.style.getPropertyValue(key).includes("var(")) b.style.removeProperty(key);
            b.setAttribute(key, v);
          }
        }
      }
    }
    async function copyTurn({ node, role, parts }, stats) {
      if (!parts) return copyBlock(node, role, stats);
      const html = [], plain = [];
      for (const part of parts) {
        const item = await copyBlock(part, role, stats, true);
        if (item.html.trim()) html.push(item.html);
        if (item.plain) plain.push(item.plain);
      }
      return { role, html: html.join("\n"), plain: plain.join("\n\n") };
    }
    async function copyBlock(node, role, stats, outer = false) {
      const copy = outer ? document.createElement("div") : node.cloneNode(true);
      if (outer) copy.append(node.cloneNode(true));
      const descendants = outer ? [node, ...node.querySelectorAll("*")] : node.querySelectorAll("*");
      const equivalents = copy.querySelectorAll("*");
      const ignore = [];
      for (let i = 0; i < descendants.length; i++) {
        const child = descendants[i];
        if (child.closest("svg,.katex,pre,code")) continue;
        if (child.matches(omitSelector) || child.matches('.sr-only,.author,[data-testid*="turn-actions"],[data-testid*="message-actions"]') || child.matches("[style],[data-message-author-role],.hidden") && getComputedStyle(child).display === "none")
          ignore.push(equivalents[i]);
      }
      const originals = outer && node.matches("svg,img,canvas,iframe") ? [node, ...node.querySelectorAll("svg,img,canvas,iframe")] : node.querySelectorAll("svg,img,canvas,iframe");
      const clones = copy.querySelectorAll("svg,img,canvas,iframe");
      for (const element of ignore) element.remove();
      for (let i = 0; i < originals.length; i++) {
        const a = originals[i], b = clones[i];
        if (!copy.contains(b) || a.parentElement?.closest("svg")) continue;
        if (a.localName === "svg") {
          copySvg(a, b);
          continue;
        }
        if (a.closest("nav,.sr-only") || a.localName === "img" && a.naturalWidth > 0 && a.naturalWidth < 40 && a.naturalHeight < 40) {
          b.remove();
          continue;
        }
        const alt = (a.getAttribute("alt") || a.title || "Image").slice(0, 140);
        if (a.localName === "img" && /^data:image\/svg\+xml[;,]/i.test(a.currentSrc || a.src)) {
          b.setAttribute("src", a.currentSrc || a.src);
          b.removeAttribute("srcset");
          continue;
        }
        const data = a.localName === "iframe" ? "" : await localImage(a).catch(() => "");
        if (!data || data.length + stats.imageSize > 26e6) {
          stats.missing++;
          b.replaceWith(document.createTextNode("[Figure unavailable \xB7 " + alt + "]"));
        } else {
          stats.imageSize += data.length;
          const img = document.createElement("img");
          img.setAttribute("src", data);
          img.setAttribute("alt", alt);
          b.replaceWith(img);
        }
      }
      for (const el of copy.querySelectorAll(
        'script,link,form,nav,noscript,template,textarea,.sr-only,[contenteditable=true],[hidden],[inert],[data-testid*="copy-turn"],[data-testid*="good-response"],[data-testid*="bad-response"]'
      ))
        el.remove();
      for (const el of copy.querySelectorAll("button,[role=button]")) {
        if (el.querySelector("img,pre,table,svg")) el.replaceWith(...el.childNodes);
        else el.remove();
      }
      for (const pre of copy.querySelectorAll("pre")) {
        const info = pre.querySelector("code")?.className || "";
        const header = pre.querySelector("[data-language]")?.dataset.language || pre.querySelector("div")?.firstElementChild?.textContent?.trim();
        if (!info.includes("language-") && header && /^[a-z0-9+#.-]{1,25}$/i.test(header))
          pre.setAttribute("data-language", header.toLowerCase());
      }
      if (role === "user") {
        const wrapper = copy.matches(".whitespace-pre-wrap") ? copy : copy.querySelector(".whitespace-pre-wrap");
        if (wrapper && !wrapper.querySelector("pre,img,svg")) {
          const chunks = wrapper.textContent.split("\n");
          wrapper.replaceChildren();
          chunks.forEach((item, i) => {
            if (i) wrapper.append(document.createElement("br"));
            wrapper.append(document.createTextNode(item));
          });
        }
      }
      for (const item of copy.querySelectorAll("script,style,link,template"))
        if (!item.closest("svg")) item.remove();
      const plain = copy.textContent.trim();
      return { role, html: copy.innerHTML, plain };
    }
    async function capture(request) {
      if (request.path && location.pathname.replace(/\/$/, "") !== request.path) return { status: "waiting" };
      if (isBusy()) return { status: "streaming" };
      if (jobInProgress) return { status: "waiting" };
      const controller = new AbortController();
      jobInProgress = { id: request.id, controller };
      button.disabled = false;
      button.title = "Stop reading this conversation";
      button.setAttribute("aria-label", button.title);
      span.textContent = "Reading conversation\u2026";
      const initial = location.href;
      const progress = ({ users, answers }) => {
        span.textContent = "Reading " + (users + answers) + " messages \xB7 Stop";
      };
      try {
        const result = await readHistory({
          copyTurn,
          busy: isBusy,
          progress,
          signal: controller.signal,
          initial
        });
        if (location.href !== initial) return { status: "changed" };
        const title = document.title.replace(/\s*[-|–]\s*ChatGPT$/i, "").replace(/^ChatGPT\s*[-|–]\s*/i, "").trim();
        return { ...result, title, path: location.pathname };
      } finally {
        jobInProgress = null;
        button.disabled = false;
        span.textContent = button.title = label;
        button.setAttribute("aria-label", label);
      }
    }
    chrome.runtime.onMessage.addListener((request, sender, reply) => {
      if (sender.id !== chrome.runtime.id) return;
      if (request.type === "chat-to-pdf-status") {
        place();
        reply({ ready: host.isConnected, chat: onChat() });
        return;
      }
      if (sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("index.html")) return;
      if (request.type === "print-original") {
        reply(!jobInProgress && !isBusy() && printOriginal(request.path));
        return;
      }
      if (request.type === "stop-capture") {
        if (jobInProgress && request.id === jobInProgress.id) jobInProgress.controller.abort();
        reply(true);
        return;
      }
      if (request.type !== "capture-conversation") return;
      capture(request).then(reply, () => reply({ status: "error" }));
      return true;
    });
  })();
})();
