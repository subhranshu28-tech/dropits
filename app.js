/* Dropits clone — client logic for the real-style composer + receive flow. */
(function () {
  "use strict";

  var API_BASE = (function () {
    if (typeof window !== "undefined" && window.DROPITS_API_BASE) {
      return String(window.DROPITS_API_BASE).replace(/\/+$/, "");
    }
    if (typeof location !== "undefined" && /^https?:$/.test(location.protocol)) {
      return location.origin + "/api";
    }
    return "https://dropit-backend.sharebox.workers.dev/api";
  })();

  var API_ORIGIN = (function () {
    if (typeof location !== "undefined" && /^https?:$/.test(location.protocol)) return location.origin;
    return "https://dropit-backend.sharebox.workers.dev";
  })();

  var EXPIRY_LABELS = { 600: "10 minutes", 3600: "1 hour", 86400: "24 hours" };
  var EXPIRY_SHORT = { 600: "10m", 3600: "1h", 86400: "24h" };
  var MAX_FILE_BYTES = 50 * 1024 * 1024;

  var state = {
    mode: "file",
    expiresIn: 600,
    files: [],
    passwordProtected: false,
    pin: null,
    shareId: null,
    managementToken: null,
    receiveCode: "",
    receiveRequiresPassword: false,
    receivePromptCode: null,
    loading: false,
  };

  function $(id) { return document.getElementById(id); }
  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var els = {};

  function cacheElements() {
    els.headerNewShare = $("header-new-share");
    els.headerToolsMenu = $("header-tools-menu");
    els.heroStart = $("hero-start");
    els.heroReceive = $("hero-receive");
    els.heroDropArea = $("hero-drop-area");
    els.ctaStart = $("cta-start");
    els.ctaReceive = $("cta-receive");

    els.tabs = $("composer-tabs");
    els.expiry = $("composer-expiry");
    els.passwordToggle = $("password-toggle");
    els.passwordPanel = $("password-panel");
    els.passwordInput = $("password-input");
    els.passwordVisibility = $("password-visibility");
    els.actionPasswordBadge = $("action-password-badge");

    els.filePanel = $("file-panel");
    els.codePanel = $("code-panel");
    els.textPanel = $("text-panel");
    els.fileInput = $("file-input");
    els.dropzone = $("dropzone");
    els.fileList = $("file-list");
    els.codeInput = $("code-input");
    els.codeLanguage = $("code-language");
    els.textInput = $("text-input");

    els.shareBtn = $("share-btn");
    els.shareBtnLabel = $("share-btn-label");
    els.composerShare = $("composer-share");
    els.composerResult = $("composer-result");
    els.composerError = $("composer-error");
    els.shareCard = $("share-card");
    els.receiveCard = $("receive-card");

    els.resultExpiry = $("result-expiry");
    els.resultProtectedPill = $("result-protected-pill");
    els.resultPin = $("result-pin");
    els.pinQr = $("pin-qr");
    els.copyPin = $("copy-pin");
    els.copyLink = $("copy-link");
    els.downloadQr = $("download-qr");
    els.openReceive = $("open-receive");
    els.createAnother = $("create-another");
    els.deleteDrop = $("delete-drop");

    els.receiveDigits = $("receive-digits");
    els.receiveInputs = all(".receive-digit-box", els.receiveDigits);
    els.receiveActions = $("receive-actions");
    els.unlockBtn = $("unlock-btn");
    els.unlockBtnLabel = $("unlock-btn-label");
    els.receivePasswordWrap = $("receive-password-wrap");
    els.receivePassword = $("receive-password");
    els.receivePasswordSubmit = $("receive-password-submit");
    els.receiveError = $("receive-error");
    els.receiveResult = $("receive-result");
    els.receiveClear = $("receive-clear");

    els.toast = $("toast");
    els.siteSearch = $("site-search");
    els.mobileMenu = document.querySelector(".mobile-menu");
    els.mobileSidebar = $("dropit-mobile-sidebar");
  }

  // ---------- helpers ----------
  function resolveUrl(url) {
    if (!url) return "";
    var value = String(url).trim();
    if (!value) return "";
    if (/^(https?:|blob:|data:)/.test(value)) return value;
    return API_ORIGIN + (value.charAt(0) === "/" ? value : "/" + value);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatBytes(bytes) {
    var n = Number(bytes);
    if (!isFinite(n) || n < 0) return "";
    if (n < 1024) return n + " B";
    var units = ["KB", "MB", "GB"];
    var i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < units.length - 1);
    return (n >= 10 ? n.toFixed(0) : n.toFixed(1)) + " " + units[i];
  }

  var toastTimer = null;
  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    els.toast.classList.add("toast-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove("toast-show");
      setTimeout(function () { els.toast.hidden = true; }, 220);
    }, 3200);
  }

  function showError(message) {
    if (!els.composerError) return;
    els.composerError.textContent = message;
    els.composerError.hidden = false;
  }

  function clearError() {
    if (!els.composerError) return;
    els.composerError.hidden = true;
    els.composerError.textContent = "";
  }

  function receiveUrl(code) {
    var base = "https://dropits.xyz";
    if (typeof location !== "undefined" && /^https?:$/.test(location.protocol)) {
      var host = location.hostname;
      var local = host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "[::1]";
      if (!local) base = location.origin;
    }
    return base + "/receive?code=" + encodeURIComponent(code);
  }

  function copyText(text, label) {
    var done = function (ok) {
      toast(ok ? (label || "Copied") + " copied!" : "Could not copy. Select it manually.");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(); });
    } else {
      fallback();
    }
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        ta.remove();
        done(ok);
      } catch (e) {
        done(false);
      }
    }
  }

  async function downloadUrl(url, filename) {
    var res = await fetch(resolveUrl(url));
    if (!res.ok) throw new Error("Download failed with status " + res.status);
    var blob = await res.blob();
    saveBlob(blob, filename || "dropits-drop");
  }

  function saveBlob(blob, filename) {
    var obj = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = obj;
    a.download = filename || "dropits-drop";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(obj); }, 5000);
  }

  function codeTitle(code) { return "Drop #" + code; }

  // ---------- view switching ----------
  function showShare(options) {
    options = options || {};
    els.receiveCard.hidden = true;
    els.shareCard.hidden = false;
    if (options.reset) resetComposer();
    els.shareCard.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function showReceive() {
    els.shareCard.hidden = true;
    els.receiveCard.hidden = false;
    els.receiveCard.scrollIntoView({ behavior: "smooth", block: "center" });
    resetReceive();
    setTimeout(function () { els.receiveInputs[0].focus(); }, 260);
  }

  function setMode(mode) {
    state.mode = mode;
    all(".composer-tab-btn", els.tabs).forEach(function (btn) {
      var active = btn.getAttribute("data-mode") === mode;
      btn.classList.toggle("active", active);
      btn.classList.toggle("inactive", !active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    els.filePanel.hidden = mode !== "file";
    els.codePanel.hidden = mode !== "code";
    els.textPanel.hidden = mode !== "text";
    clearError();
    if (mode === "code") els.codeInput.focus();
    if (mode === "text") els.textInput.focus();
  }

  function setExpiry(seconds) {
    state.expiresIn = Number(seconds);
    all(".composer-expiry-btn", els.expiry).forEach(function (btn) {
      btn.classList.toggle("active", Number(btn.getAttribute("data-expiry")) === state.expiresIn);
    });
  }

  function setPasswordPanel(open) {
    state.passwordProtected = open;
    els.passwordPanel.hidden = !open;
    els.passwordToggle.classList.toggle("active", open);
    els.passwordToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      els.passwordInput.focus();
    } else {
      els.passwordInput.value = "";
      els.passwordInput.type = "password";
      els.passwordVisibility.textContent = "Show";
      updatePasswordBadge();
    }
  }

  function updatePasswordBadge() {
    var on = state.passwordProtected && els.passwordInput.value.trim().length > 0;
    els.actionPasswordBadge.hidden = !on;
  }

  // ---------- file picker ----------
  function addFiles(fileList) {
    var incoming = Array.prototype.slice.call(fileList || []);
    if (!incoming.length) return;
    clearError();
    incoming.forEach(function (file) {
      if (file.size > MAX_FILE_BYTES) {
        showError(file.name + " is larger than the 50 MB limit.");
        return;
      }
      var duplicate = state.files.some(function (f) {
        return f.name === file.name && f.size === file.size && f.lastModified === file.lastModified;
      });
      if (!duplicate) state.files.push(file);
    });
    renderFiles();
  }

  function renderFiles() {
    var hasFiles = state.files.length > 0;
    els.dropzone.hidden = hasFiles;
    els.fileList.hidden = !hasFiles;
    els.fileList.innerHTML = "";

    state.files.forEach(function (file, index) {
      var row = document.createElement("div");
      row.className = "composer-selected-file";
      row.innerHTML =
        '<div style="display:flex;align-items:center;gap:14px;min-width:0;flex:1;">' +
          '<div class="composer-selected-file-icon"><svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"></path><path d="M14 2v5a1 1 0 0 0 1 1h5"></path></svg></div>' +
          '<div style="min-width:0;flex:1;">' +
            '<p class="composer-file-name">' + escapeHtml(file.name) + '</p>' +
            '<p class="composer-file-meta">' + escapeHtml(formatBytes(file.size)) + ' • Ready to drop</p>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="composer-file-remove" title="Remove file" aria-label="Remove ' + escapeHtml(file.name) + '">' +
          '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>' +
        '</button>';
      row.querySelector(".composer-file-remove").addEventListener("click", function () {
        state.files.splice(index, 1);
        renderFiles();
      });
      els.fileList.appendChild(row);
    });

    if (hasFiles) {
      var footer = document.createElement("div");
      footer.className = "composer-file-footer";
      footer.innerHTML =
        '<span>' + state.files.length + ' file' + (state.files.length === 1 ? '' : 's') + ' selected</span>' +
        '<button type="button" class="composer-add-more">+ Add more files</button>';
      footer.querySelector(".composer-add-more").addEventListener("click", function () {
        els.fileInput.click();
      });
      els.fileList.appendChild(footer);
    } else {
      els.fileInput.value = "";
    }
  }

  // ---------- create flow ----------
  async function createShare() {
    if (state.loading) return;
    clearError();
    var mode = state.mode;
    var password = state.passwordProtected ? els.passwordInput.value.trim() : "";
    if (state.passwordProtected && !password) {
      showError("Please enter a password, or turn off password protection.");
      els.passwordInput.focus();
      return;
    }
    if (mode === "file" && state.files.length === 0) {
      showError("Please choose at least one file to share.");
      return;
    }
    if (mode === "code" && !els.codeInput.value.trim()) {
      showError("Please paste a code snippet before creating the drop.");
      els.codeInput.focus();
      return;
    }
    if (mode === "text" && !els.textInput.value.trim()) {
      showError("Please add some text or a link before creating the drop.");
      els.textInput.focus();
      return;
    }

    setLoading(true);
    try {
      var protectedShare = Boolean(password);
      var payload = {
        expiresIn: state.expiresIn,
        isOneTimeAccess: false,
        isPublic: false,
        isPasswordProtected: protectedShare,
      };
      if (protectedShare) payload.password = password;

      if (mode === "file") {
        var imageOnly = state.files.every(function (f) { return /^image\//.test(f.type || ""); });
        var contentType = imageOnly ? "image" : "file";
        var uploaded = [];
        for (var i = 0; i < state.files.length; i++) {
          var file = state.files[i];
          var fd = new FormData();
          fd.append("file", file);
          fd.append("contentType", contentType);
          if (protectedShare) fd.append("password", password);
          var upRes = await fetch(API_BASE + "/uploads", { method: "POST", body: fd });
          var upJson = await upRes.json().catch(function () { return null; });
          if (!upRes.ok || !upJson || upJson.success === false) {
            throw new Error((upJson && upJson.error && (upJson.error.message || upJson.error.code)) || ("Upload failed with status " + upRes.status));
          }
          var d = upJson.data || {};
          uploaded.push({
            fileName: d.fileName || file.name,
            fileSize: d.fileSize == null ? file.size : d.fileSize,
            mimeType: d.mimeType || file.type || "application/octet-stream",
            storageBucket: d.storageBucket,
            storagePath: d.storagePath,
          });
        }
        var first = uploaded[0] || {};
        payload.contentType = contentType;
        payload.files = uploaded;
        payload.fileName = first.fileName || null;
        payload.fileSize = first.fileSize == null ? null : first.fileSize;
        payload.mimeType = first.mimeType || null;
        payload.storageBucket = first.storageBucket;
        payload.storagePath = first.storagePath;
      } else {
        payload.contentType = mode;
        payload.content = mode === "code" ? els.codeInput.value : els.textInput.value;
        if (mode === "code") payload.language = els.codeLanguage.value || "text";
      }

      var res = await fetch(API_BASE + "/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      var json = await res.json().catch(function () { return null; });
      if (!res.ok || !json || json.success === false) {
        throw new Error((json && json.error && (json.error.message || json.error.code)) || ("Share creation failed with status " + res.status));
      }
      var share = json.data && json.data.share;
      state.pin = (json.data && json.data.accessCode) || (share && share.accessCode) || null;
      state.shareId = (share && share.id) || null;
      state.managementToken = (json.data && json.data.managementToken) || (share && share.managementToken) || null;
      if (!state.pin) throw new Error("The server did not return an access code.");
      renderResult(protectedShare);
      toast("Drop created — PIN " + state.pin);
    } catch (err) {
      showError(err && err.message ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function setLoading(loading) {
    state.loading = loading;
    els.shareBtn.disabled = loading;
    els.shareBtnLabel.textContent = loading ? "Creating..." : "Start Sharing";
  }

  function renderResult(isProtected) {
    els.composerShare.hidden = true;
    els.composerResult.hidden = false;
    els.resultExpiry.textContent = EXPIRY_LABELS[state.expiresIn] || "24 hours";
    els.resultProtectedPill.hidden = !isProtected;

    els.resultPin.innerHTML = "";
    String(state.pin).split("").forEach(function (digit) {
      var box = document.createElement("span");
      box.textContent = digit;
      box.style.cssText = "width:clamp(44px, 14vw, 54px);height:clamp(52px, 16vw, 62px);display:flex;align-items:center;justify-content:center;background:var(--surface);border:2px solid var(--primary);border-radius:12px;font-size:clamp(20px, 6vw, 26px);font-family:monospace;font-weight:800;color:var(--primary);box-shadow:var(--shadow-sm);";
      els.resultPin.appendChild(box);
    });

    var url = receiveUrl(state.pin);
    try {
      if (window.QRCode && window.QRCode.render) {
        window.QRCode.render(els.pinQr, url, { ecLevel: "H", size: 512, quietZone: 4, scale: false });
        els.pinQr.style.width = "110px";
        els.pinQr.style.height = "110px";
        els.pinQr.setAttribute("aria-label", "QR code linking to " + url);
      }
    } catch (e) {
      els.pinQr.setAttribute("aria-label", "QR code unavailable: " + e.message);
    }
    els.composerResult.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetComposer() {
    state.pin = null;
    state.shareId = null;
    state.managementToken = null;
    state.files = [];
    state.passwordProtected = false;
    els.composerShare.hidden = false;
    els.composerResult.hidden = true;
    els.composerError.hidden = true;
    els.fileInput.value = "";
    els.codeInput.value = "";
    els.textInput.value = "";
    setPasswordPanel(false);
    els.actionPasswordBadge.hidden = true;
    els.resultPin.innerHTML = "";
    renderFiles();
    setMode("file");
    setExpiry(600);
  }

  async function deleteDrop() {
    if (!state.shareId || !state.managementToken) {
      toast("This drop cannot be deleted from here.");
      return;
    }
    if (!window.confirm("Delete this drop now? The PIN will stop working.")) return;
    try {
      var res = await fetch(API_BASE + "/shares/" + encodeURIComponent(state.shareId), {
        method: "DELETE",
        headers: { "X-Management-Token": state.managementToken },
      });
      var json = await res.json().catch(function () { return null; });
      if (!res.ok && !(json && json.success)) {
        throw new Error((json && json.error && (json.error.message || json.error.code)) || ("Delete failed with status " + res.status));
      }
      resetComposer();
      toast("Drop deleted.");
    } catch (err) {
      toast("Delete failed: " + (err.message || "unknown error"));
    }
  }

  function downloadQr() {
    try {
      var data = els.pinQr.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = data;
      a.download = "dropits-" + (state.pin || "qr") + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast("QR code downloaded.");
    } catch (e) {
      toast("Could not download the QR code.");
    }
  }

  // ---------- receive flow ----------
  function resetReceive() {
    state.receiveCode = "";
    state.receiveRequiresPassword = false;
    state.receivePromptCode = null;
    els.receiveInputs.forEach(function (input) { input.value = ""; });
    els.receivePassword.value = "";
    els.receivePassword.type = "password";
    els.receivePasswordWrap.hidden = true;
    els.receiveActions.hidden = false;
    els.receiveActions.style.display = "flex";
    els.receiveDigits.hidden = false;
    els.receiveDigits.style.display = "flex";
    els.receiveResult.innerHTML = "";
    els.receiveError.hidden = true;
    els.receiveClear.hidden = true;
  }

  function setReceiveCode(code) {
    var digits = String(code || "").replace(/\D/g, "").slice(0, 4).split("");
    els.receiveInputs.forEach(function (input, i) { input.value = digits[i] || ""; });
    if (digits.length === 4) els.unlockBtn.focus();
  }

  function getReceiveCode() {
    return els.receiveInputs.map(function (input) { return input.value.replace(/\D/g, ""); }).join("");
  }

  function syncPasswordPrompt() {
    if (!state.receiveRequiresPassword) return;
    if (getReceiveCode() === state.receivePromptCode) return;
    state.receiveRequiresPassword = false;
    state.receivePromptCode = null;
    els.receivePassword.value = "";
    els.receivePassword.type = "password";
    els.receivePasswordWrap.hidden = true;
  }

  function showReceiveError(message) {
    els.receiveError.textContent = message;
    els.receiveError.hidden = false;
  }

  function clearReceiveError() {
    els.receiveError.hidden = true;
    els.receiveError.textContent = "";
  }

  async function unlockReceive() {
    clearReceiveError();
    var code = getReceiveCode();
    if (code.length !== 4) {
      showReceiveError("Enter all 4 digits of the access code.");
      return;
    }
    var password = els.receivePassword.value.trim();
    if (state.receiveRequiresPassword && state.receivePromptCode === code && !password) {
      showReceiveError("Enter the password to unlock this drop.");
      els.receivePassword.focus();
      return;
    }

    els.unlockBtn.disabled = true;
    els.unlockBtnLabel.textContent = "Unlocking...";
    els.receivePasswordSubmit.disabled = true;

    try {
      var body = { accessCode: code };
      if (password) body.password = password;
      var res = await fetch(API_BASE + "/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      var json = await res.json().catch(function () { return null; });

      if (json && json.requiresPassword === true) {
        state.receiveRequiresPassword = true;
        state.receivePromptCode = code;
        els.receivePasswordWrap.hidden = false;
        if (json.error && (json.error.code === "INVALID_PASSWORD" || res.status === 401)) {
          showReceiveError("Incorrect password. Please try again.");
        } else {
          showReceiveError("This drop is password protected. Enter its password to continue.");
        }
        els.receivePassword.focus();
        return;
      }

      if (!res.ok || !json || json.success === false || !json.data || !json.data.share) {
        var message = (json && json.error && (json.error.message || json.error.code)) || "No active drop was found for that PIN.";
        if (json && json.error && json.error.code === "SHARE_NOT_FOUND") message = "No active drop was found for that PIN.";
        if (json && json.error && json.error.code === "SHARE_EXPIRED") message = "That drop has expired.";
        showReceiveError(message);
        return;
      }

      state.receiveCode = code;
      state.receiveRequiresPassword = false;
      state.receivePromptCode = null;
      renderReceived(json.data.share, code);
      toast("Drop unlocked.");
    } catch (err) {
      showReceiveError(err && err.message ? err.message : "Could not reach the Dropits server.");
    } finally {
      els.unlockBtn.disabled = false;
      els.unlockBtnLabel.textContent = "Unlock & Receive";
      els.receivePasswordSubmit.disabled = false;
    }
  }

  function receiveBadge(type, code) {
    return '<span style="padding:2px 8px;border-radius:6px;background:var(--primary);color:#FFFFFF;font-size:11px;font-weight:800;font-family:monospace;">' +
      escapeHtml((type || "text").toUpperCase()) + ' #' + escapeHtml(code) + '</span>';
  }

  function renderReceived(share, code) {
    var type = share.contentType || "text";
    var files = Array.isArray(share.files) && share.files.length
      ? share.files
      : (share.fileName || share.downloadUrl ? [{ fileName: share.fileName, fileSize: share.fileSize, mimeType: share.mimeType, downloadUrl: share.downloadUrl }] : []);
    var title = share.title || (files.length ? (files.length > 1 ? files.length + " files" : files[0].fileName) : (type === "code" ? "Code snippet" : "Shared text"));

    els.receiveDigits.hidden = true;
    els.receiveDigits.style.display = "none";
    els.receiveActions.hidden = true;
    els.receiveActions.style.display = "none";
    els.receivePasswordWrap.hidden = true;
    els.receiveClear.hidden = false;
    els.receiveResult.innerHTML = "";

    var card = document.createElement("div");
    card.style.cssText = "margin-top:24px;border-radius:18px;border:1px solid var(--border);background:var(--surface-subtle);text-align:left;overflow:hidden;";

    var header = document.createElement("div");
    header.style.cssText = "padding:12px 18px;background:var(--surface);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:8px;";
    header.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
        receiveBadge(type, code) +
        '<strong style="font-size:13.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(title) + '</strong>' +
      '</div>' +
      (share.isPasswordProtected || share.requiresPassword || share.hasPassword ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:rgba(245,158,11,0.12);color:#F59E0B;font-size:11px;font-weight:700;white-space:nowrap;">Protected</span>' : '');
    card.appendChild(header);

    var body = document.createElement("div");
    body.style.cssText = "padding:16px;";

    if (type === "file" || type === "image") {
      if (type === "image" && files.length) {
        var img = document.createElement("img");
        img.alt = files[0].fileName || "Shared image";
        img.src = resolveUrl(files[0].previewUrl || files[0].downloadUrl || share.previewUrl || share.downloadUrl);
        img.className = "receive-image-preview";
        img.style.cssText = "display:block;max-width:100%;max-height:360px;margin:0 auto 14px;border-radius:12px;border:1px solid var(--border);object-fit:contain;background:#fff;";
        img.addEventListener("error", function () { img.remove(); });
        body.appendChild(img);
      }
      var list = document.createElement("div");
      list.className = "receive-files";
      files.forEach(function (file) {
        var row = document.createElement("div");
        row.className = "receive-file";
        row.innerHTML =
          '<div class="receive-file-meta">' +
            '<span class="receive-file-name">' + escapeHtml(file.fileName || "Shared file") + '</span>' +
            '<span class="receive-file-size">' + escapeHtml(formatBytes(file.fileSize)) + ' • ' + escapeHtml(file.mimeType || "file") + '</span>' +
          '</div>';
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-primary";
        btn.textContent = "Download";
        btn.style.cssText = "padding:7px 14px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;flex-shrink:0;";
        btn.addEventListener("click", function () {
          downloadUrl(file.downloadUrl || share.downloadUrl, file.fileName || "dropits-file")
            .then(function () { toast("Downloading " + (file.fileName || "file") + "..."); })
            .catch(function (err) { showReceiveError("Download failed: " + err.message); });
        });
        row.appendChild(btn);
        list.appendChild(row);
      });
      body.appendChild(list);

      var fileActions = document.createElement("div");
      fileActions.style.cssText = "margin-top:14px;display:flex;align-items:center;justify-content:flex-end;gap:8px;";
      var downloadAll = document.createElement("button");
      downloadAll.type = "button";
      downloadAll.className = "btn-primary";
      downloadAll.textContent = files.length > 1 ? "Download all" : "Download";
      downloadAll.style.cssText = "padding:8px 16px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;";
      downloadAll.addEventListener("click", function () {
        files.forEach(function (file, i) {
          setTimeout(function () {
            downloadUrl(file.downloadUrl || share.downloadUrl, file.fileName || "dropits-file").catch(function (err) {
              showReceiveError("Download failed: " + err.message);
            });
          }, i * 400);
        });
      });
      fileActions.appendChild(downloadAll);
      body.appendChild(fileActions);
    } else {
      var pre = document.createElement("pre");
      pre.textContent = share.content || "";
      pre.style.cssText = "margin:0;padding:12px;border-radius:10px;background:#0B1220;color:#F8FAFC;font-size:12.5px;font-family:'JetBrains Mono',monospace;max-height:320px;overflow:auto;white-space:pre-wrap;word-break:break-word;";
      body.appendChild(pre);

      var actions = document.createElement("div");
      actions.style.cssText = "margin-top:14px;display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;";
      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn-secondary";
      copyBtn.textContent = "Copy Content";
      copyBtn.style.cssText = "padding:8px 14px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;";
      copyBtn.addEventListener("click", function () { copyText(share.content || "", "Content"); });
      var saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn-primary";
      saveBtn.textContent = "Download";
      saveBtn.style.cssText = "padding:8px 16px;border-radius:10px;font-size:12.5px;font-weight:700;cursor:pointer;";
      saveBtn.addEventListener("click", function () {
        var extension = type === "code" ? ".txt" : ".txt";
        saveBlob(new Blob([share.content || ""], { type: "text/plain;charset=utf-8" }), (title || "dropits-content") + extension);
      });
      actions.appendChild(copyBtn);
      actions.appendChild(saveBtn);
      body.appendChild(actions);
    }

    card.appendChild(body);
    els.receiveResult.appendChild(card);
  }

  function setReceiveLoading(loading) {
    els.unlockBtn.disabled = loading;
    els.unlockBtnLabel.textContent = loading ? "Unlocking..." : "Unlock & Receive";
  }

  // ---------- event wiring ----------
  function wireComposer() {
    all(".composer-tab-btn", els.tabs).forEach(function (btn) {
      btn.addEventListener("click", function () { setMode(btn.getAttribute("data-mode")); });
    });
    all(".composer-expiry-btn", els.expiry).forEach(function (btn) {
      btn.addEventListener("click", function () { setExpiry(btn.getAttribute("data-expiry")); });
    });

    els.passwordToggle.addEventListener("click", function () {
      setPasswordPanel(els.passwordPanel.hidden);
    });
    els.passwordVisibility.addEventListener("click", function () {
      var show = els.passwordInput.type === "password";
      els.passwordInput.type = show ? "text" : "password";
      els.passwordVisibility.textContent = show ? "Hide" : "Show";
      els.passwordVisibility.setAttribute("aria-label", show ? "Hide password" : "Show password");
      els.passwordInput.focus();
    });
    els.passwordInput.addEventListener("input", updatePasswordBadge);

    els.dropzone.addEventListener("click", function () { els.fileInput.click(); });
    els.dropzone.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        els.fileInput.click();
      }
    });
    els.dropzone.addEventListener("dragover", function (event) {
      event.preventDefault();
      els.dropzone.classList.add("dragover");
    });
    els.dropzone.addEventListener("dragleave", function () { els.dropzone.classList.remove("dragover"); });
    els.dropzone.addEventListener("drop", function (event) {
      event.preventDefault();
      els.dropzone.classList.remove("dragover");
      addFiles(event.dataTransfer && event.dataTransfer.files);
    });
    els.fileInput.addEventListener("change", function () {
      addFiles(els.fileInput.files);
      els.fileInput.value = "";
    });

    els.shareBtn.addEventListener("click", createShare);
    els.textInput.addEventListener("keydown", function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") createShare();
    });
    els.codeInput.addEventListener("keydown", function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") createShare();
    });

    els.copyPin.addEventListener("click", function () { copyText(state.pin || "", "PIN"); });
    els.copyLink.addEventListener("click", function () { copyText(receiveUrl(state.pin || ""), "Link"); });
    els.downloadQr.addEventListener("click", downloadQr);
    els.openReceive.addEventListener("click", function () {
      showReceive();
      setReceiveCode(state.pin || "");
    });
    els.createAnother.addEventListener("click", resetComposer);
    els.deleteDrop.addEventListener("click", deleteDrop);
  }

  function wireReceive() {
    els.receiveInputs.forEach(function (input, index) {
      input.addEventListener("input", function () {
        var digits = input.value.replace(/\D/g, "");
        input.value = digits.slice(-1);
        clearReceiveError();
        syncPasswordPrompt();
        if (input.value && index < els.receiveInputs.length - 1) {
          els.receiveInputs[index + 1].focus();
        }
        if (getReceiveCode().length === 4) els.unlockBtn.focus();
      });
      input.addEventListener("keydown", function (event) {
        if (event.key === "Backspace" && !input.value && index > 0) {
          event.preventDefault();
          els.receiveInputs[index - 1].focus();
          els.receiveInputs[index - 1].value = "";
          syncPasswordPrompt();
        } else if (event.key === "ArrowLeft" && index > 0) {
          event.preventDefault();
          els.receiveInputs[index - 1].focus();
        } else if (event.key === "ArrowRight" && index < els.receiveInputs.length - 1) {
          event.preventDefault();
          els.receiveInputs[index + 1].focus();
        } else if (event.key === "Enter") {
          event.preventDefault();
          unlockReceive();
        }
      });
      input.addEventListener("paste", function (event) {
        event.preventDefault();
        var text = (event.clipboardData || window.clipboardData).getData("text");
        var digits = String(text || "").replace(/\D/g, "").slice(0, 4);
        if (!digits) return;
        digits.split("").forEach(function (digit, i) {
          if (els.receiveInputs[i]) els.receiveInputs[i].value = digit;
        });
        var next = Math.min(digits.length, 3);
        els.receiveInputs[next].focus();
        clearReceiveError();
        syncPasswordPrompt();
        if (digits.length === 4) els.unlockBtn.focus();
      });
    });

    els.unlockBtn.addEventListener("click", unlockReceive);
    els.receivePasswordSubmit.addEventListener("click", unlockReceive);
    els.receivePassword.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        unlockReceive();
      }
    });
    els.receiveClear.addEventListener("click", function () {
      resetReceive();
      els.receiveInputs[0].focus();
    });
  }

  function wireNav() {
    function start(event) {
      if (event) event.preventDefault();
      showShare({ reset: !els.composerResult.hidden });
    }
    function receive(event) {
      if (event) event.preventDefault();
      showReceive();
    }
    [els.headerNewShare, els.heroStart, els.ctaStart].forEach(function (el) {
      if (el) el.addEventListener("click", start);
    });
    [els.heroReceive, els.ctaReceive].forEach(function (el) {
      if (el) el.addEventListener("click", receive);
    });
    if (els.heroDropArea) {
      els.heroDropArea.addEventListener("click", function (event) {
        event.preventDefault();
        showShare();
        setMode("file");
        setTimeout(function () { els.fileInput.click(); }, 180);
      });
    }
    if (els.headerToolsMenu) {
      els.headerToolsMenu.addEventListener("click", function () {
        var tools = document.getElementById("tools");
        if (tools) tools.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    function openMobile() {
      if (!els.mobileSidebar) return;
      els.mobileSidebar.hidden = false;
      document.body.classList.add("mobile-menu-open");
      if (els.mobileMenu) els.mobileMenu.setAttribute("aria-expanded", "true");
      var first = els.mobileSidebar.querySelector("a, button");
      if (first) setTimeout(function () { first.focus(); }, 60);
    }
    function closeMobile(returnFocus) {
      if (!els.mobileSidebar || els.mobileSidebar.hidden) return;
      els.mobileSidebar.hidden = true;
      document.body.classList.remove("mobile-menu-open");
      if (els.mobileMenu) {
        els.mobileMenu.setAttribute("aria-expanded", "false");
        if (returnFocus) els.mobileMenu.focus();
      }
    }
    if (els.mobileMenu) {
      els.mobileMenu.addEventListener("click", function () {
        if (els.mobileSidebar && els.mobileSidebar.hidden) openMobile();
        else closeMobile(true);
      });
    }
    if (els.mobileSidebar) {
      all("[data-mobile-close]", els.mobileSidebar).forEach(function (el) {
        el.addEventListener("click", function () { closeMobile(true); });
      });
      var mobileTools = els.mobileSidebar.querySelector("[data-mobile-tools]");
      if (mobileTools) {
        mobileTools.addEventListener("click", function () {
          closeMobile(false);
          var tools = document.getElementById("tools");
          if (tools) tools.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      var mobileShare = els.mobileSidebar.querySelector("[data-mobile-share]");
      if (mobileShare) {
        mobileShare.addEventListener("click", function () {
          closeMobile(false);
          start();
        });
      }
      var mobileReceive = els.mobileSidebar.querySelector("[data-mobile-receive]");
      if (mobileReceive) {
        mobileReceive.addEventListener("click", function () {
          closeMobile(false);
          receive();
        });
      }
    }
    all(".header-nav-desktop a").forEach(function (link) {
      if (/#/.test(link.getAttribute("href") || "")) {
        link.addEventListener("click", function (event) {
          var target = document.querySelector(link.getAttribute("href"));
          if (target) {
            event.preventDefault();
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      }
    });

    document.addEventListener("keydown", function (event) {
      var tag = (event.target && event.target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select";
      if (event.key === "/" && !typing && els.siteSearch) {
        event.preventDefault();
        els.siteSearch.focus();
      }
      if (event.key === "Escape" && document.activeElement === els.siteSearch) {
        els.siteSearch.blur();
      }
      if (event.key === "Escape") closeMobile(true);
    });
    if (els.siteSearch) {
      els.siteSearch.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          var q = els.siteSearch.value.trim();
          if (q) {
            window.open("https://dropits.xyz/tools?q=" + encodeURIComponent(q), "_blank", "noopener");
          } else {
            var tools = document.getElementById("tools");
            if (tools) tools.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      });
    }
  }

  function wireTools() {
    var cards = all(".pdf-tool-card-compact");
    var buttons = all("[data-filter]");

    function filterTools(filter) {
      buttons.forEach(function (button) {
        var active = button.getAttribute("data-filter") === filter;
        button.style.border = "1px solid " + (active ? "var(--primary)" : "var(--border)");
        button.style.backgroundColor = active ? "#EFF6FF" : "var(--surface)";
        button.style.color = active ? "var(--primary)" : "var(--text-secondary)";
        button.style.fontWeight = active ? "700" : "500";
      });
      cards.forEach(function (card) {
        var category = card.getAttribute("data-category") || "";
        var show = filter === "all" ? category !== "share" : category === filter;
        if (show) {
          card.hidden = false;
          card.style.display = "";
        } else {
          card.hidden = true;
        }
      });
    }

    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        filterTools(button.getAttribute("data-filter"));
      });
    });

    all("[data-share-mode]").forEach(function (card) {
      card.addEventListener("click", function () {
        showShare({ reset: !els.composerResult.hidden });
        setMode(card.getAttribute("data-share-mode"));
        els.shareCard.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    filterTools("all");
  }

  function wireFaq() {
    all(".faq-question").forEach(function (button) {
      button.addEventListener("click", function () {
        var answer = document.getElementById(button.getAttribute("aria-controls"));
        if (!answer) return;
        var open = button.getAttribute("aria-expanded") === "true";
        button.setAttribute("aria-expanded", open ? "false" : "true");
        answer.hidden = open;
        var icon = button.querySelector("svg");
        if (icon) icon.style.transform = open ? "rotate(0deg)" : "rotate(180deg)";
      });
    });
  }

  function init() {
    cacheElements();
    wireComposer();
    wireReceive();
    wireNav();
    wireTools();
    wireFaq();
    renderFiles();
    setMode("file");
    setExpiry(600);

    try {
      var params = new URLSearchParams(window.location.search);
      var pathname = String(window.location.pathname || "/").replace(/\/+$/, "") || "/";
      var wantsReceive = pathname === "/receive";
      var deepCode = String(params.get("code") || params.get("pin") || "").replace(/\D/g, "").slice(0, 4);
      if (wantsReceive || deepCode.length === 4) {
        showReceive();
        if (deepCode.length === 4) {
          setReceiveCode(deepCode);
          setTimeout(unlockReceive, 450);
        }
      }
    } catch (e) {
      /* URLSearchParams is always available in supported browsers */
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
