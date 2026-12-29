// MapLead Manager — lightweight vanilla JS (no build step).
(function () {
    'use strict';

    // Theme toggle (dark by default, remembered in localStorage)
    const THEME_KEY = 'maplead-theme';
    const themeToggles = Array.from(document.querySelectorAll('[data-theme-toggle]'));

    const syncThemeUi = () => {
        const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
        const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
        themeToggles.forEach((button) => {
            button.setAttribute('aria-label', label);
            button.setAttribute('title', label);
            button.setAttribute('aria-pressed', String(isDark));
        });
    };

    themeToggles.forEach((button) => {
        button.addEventListener('click', () => {
            const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
            document.documentElement.setAttribute('data-theme', next);
            try {
                window.localStorage.setItem(THEME_KEY, next);
            } catch (error) {
                /* private mode / storage blocked — theme still switches for this page */
            }
            syncThemeUi();
        });
    });

    syncThemeUi();

    const toastStack = document.getElementById('toastStack');

    function copyTextToClipboard(value) {
        const text = String(value ?? '');

        return (async () => {
            try {
                if (navigator.clipboard && window.isSecureContext) {
                    await navigator.clipboard.writeText(text);
                    return true;
                }
            } catch (error) {
                /* fall back to the legacy copy command */
            }

            try {
                const helper = document.createElement('textarea');
                helper.value = text;
                helper.setAttribute('readonly', '');
                helper.style.position = 'fixed';
                helper.style.top = '-1000px';
                helper.style.opacity = '0';
                document.body.appendChild(helper);
                helper.select();
                helper.setSelectionRange(0, text.length);
                const copied = document.execCommand('copy');
                helper.remove();
                return copied;
            } catch (error) {
                return false;
            }
        })();
    }

    function showToast(message, type = 'success') {
        if (!toastStack) {
            return;
        }
        while (toastStack.children.length >= 3) {
            toastStack.firstElementChild.remove();
        }
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        toastStack.appendChild(toast);
        window.requestAnimationFrame(() => toast.classList.add('is-visible'));
        window.setTimeout(() => {
            toast.classList.remove('is-visible');
            window.setTimeout(() => toast.remove(), 220);
        }, 2400);
    }

    // Mobile sidebar
    const body = document.body;
    document.querySelectorAll('[data-toggle-sidebar]').forEach((button) => {
        button.addEventListener('click', () => body.classList.toggle('sidebar-open'));
    });
    document.querySelectorAll('[data-close-sidebar]').forEach((backdrop) => {
        backdrop.addEventListener('click', () => body.classList.remove('sidebar-open'));
    });
    document.querySelectorAll('.sidebar .nav-link').forEach((link) => {
        link.addEventListener('click', () => body.classList.remove('sidebar-open'));
    });

    // Dismissible flash messages
    document.querySelectorAll('[data-dismiss]').forEach((button) => {
        button.addEventListener('click', () => {
            const flash = button.closest('.flash');
            if (flash) {
                flash.remove();
            }
        });
    });

    // Copy-to-clipboard buttons (Extension Sync page)
    document.querySelectorAll('[data-copy]').forEach((button) => {
        button.addEventListener('click', async () => {
            const value = button.getAttribute('data-copy') || '';
            const label = button.querySelector('[data-copy-label]');
            const original = label ? label.textContent : '';
            const copied = await copyTextToClipboard(value);

            if (label) {
                label.textContent = copied ? 'Copied!' : 'Press Ctrl+C';
                window.setTimeout(() => {
                    label.textContent = original;
                }, 1600);
            }
        });
    });

    // Leads table: clicking a row (or copying from it) highlights that row and remembers it.
    const leadsRows = Array.from(document.querySelectorAll('.leads-table tbody tr'));
    const ACTIVE_ROW_KEY = 'maplead-active-lead';
    const LEGACY_COPIED_ROW_KEY = 'maplead-last-copied-lead';

    const markActiveRow = (row, persist = true) => {
        leadsRows.forEach((current) => current.classList.remove('is-active-row'));
        if (!row) {
            return;
        }

        row.classList.add('is-active-row');

        if (persist) {
            const leadId = row.querySelector('[data-row-checkbox]')?.value || '';
            try {
                if (leadId !== '') {
                    window.localStorage.setItem(ACTIVE_ROW_KEY, leadId);
                } else {
                    window.localStorage.removeItem(ACTIVE_ROW_KEY);
                }
            } catch (error) {
                /* storage blocked — highlight still works for this page */
            }
        }
    };

    if (leadsRows.length > 0) {
        try {
            const savedLeadId = window.localStorage.getItem(ACTIVE_ROW_KEY)
                || window.localStorage.getItem(LEGACY_COPIED_ROW_KEY);
            if (savedLeadId) {
                const savedRow = leadsRows.find((row) => {
                    const checkbox = row.querySelector('[data-row-checkbox]');

                    return checkbox instanceof HTMLInputElement && checkbox.value === savedLeadId;
                });
                if (savedRow) {
                    savedRow.classList.add('is-active-row');
                }
            }
        } catch (error) {
            /* storage blocked — skip restoring the active row */
        }

        leadsRows.forEach((row) => {
            row.addEventListener('click', (event) => {
                if (event.ctrlKey || event.metaKey || event.button !== 0) {
                    return;
                }
                if (!(event.target instanceof Element)) {
                    return;
                }
                if (event.target.closest('input, select, textarea, button, option, label')) {
                    return;
                }

                markActiveRow(row);
            });
        });
    }

    // Ctrl/Cmd + click copies any text in marked scopes (leads table)
    const copyScopes = Array.from(document.querySelectorAll('[data-ctrl-copy]'));
    if (copyScopes.length > 0) {
        const setCopyMode = (active) => {
            document.body.classList.toggle('is-copy-mode', active);
            copyScopes.forEach((scope) => scope.classList.toggle('is-copy-mode', active));
        };

        window.addEventListener('keydown', (event) => {
            if (event.key === 'Control' || event.key === 'Meta') {
                setCopyMode(true);
            }
        });
        window.addEventListener('keyup', (event) => {
            if (event.key === 'Control' || event.key === 'Meta') {
                setCopyMode(false);
            }
        });
        window.addEventListener('blur', () => setCopyMode(false));

        const cleanCopyText = (value) => String(value ?? '')
            .replace(/\u00a0/g, ' ')
            .replace(/[ \t]+/g, ' ')
            .replace(/\s*\n\s*/g, ' ')
            .trim();

        const resolveCopyTarget = (target) => {
            if (!(target instanceof Element)) {
                return null;
            }
            const scope = target.closest('[data-ctrl-copy]');
            if (!scope) {
                return null;
            }

            const marked = target.closest('[data-copy-text]');
            if (marked && scope.contains(marked)) {
                const text = cleanCopyText(marked.getAttribute('data-copy-text'));
                return text !== '' ? { text, element: marked } : null;
            }

            if (target.closest('input, select, textarea, button, option, label, [data-copy-ignore], .badge')) {
                return null;
            }
            if (target.closest('svg') && !target.closest('a')) {
                return null;
            }

            const element = target.closest('a, span, small, strong, em, b, i, p');
            if (!element || !scope.contains(element)) {
                return null;
            }
            const text = cleanCopyText(element.textContent);
            if (text === '' || /^[—–\-★·\s]+$/u.test(text)) {
                return null;
            }
            return { text, element };
        };

        const flashCopied = (element) => {
            if (!element) {
                return;
            }
            element.classList.remove('is-copied');
            void element.offsetWidth;
            element.classList.add('is-copied');
            window.setTimeout(() => element.classList.remove('is-copied'), 700);
        };

        document.addEventListener('click', async (event) => {
            if (!(event.ctrlKey || event.metaKey) || event.button !== 0) {
                return;
            }
            const target = resolveCopyTarget(event.target);
            if (!target) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();

            const copied = await copyTextToClipboard(target.text);
            if (copied) {
                const shown = target.text.length > 64 ? `${target.text.slice(0, 61)}…` : target.text;
                showToast(`Copied: ${shown}`, 'success');
                flashCopied(target.element);
                const copiedRow = target.element.closest('.leads-table tbody tr');
                if (copiedRow) {
                    markActiveRow(copiedRow);
                }
            } else {
                showToast('Could not copy to clipboard. Please copy manually.', 'error');
            }
        }, true);
    }

    // Inline table updates: change status / contacted via without reloading the page
    const inlineUpdateForms = Array.from(document.querySelectorAll('.status-form, .contact-method-form'));
    inlineUpdateForms.forEach((form) => {
        const select = form.querySelector('select');
        if (!select) {
            return;
        }

        let previousValue = select.value;
        let previousClass = select.className;

        select.addEventListener('change', async () => {
            const csrfToken = form.querySelector('input[name="_token"]')?.value || '';
            const payload = new FormData(form);
            select.disabled = true;

            try {
                const response = await window.fetch(form.action, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-CSRF-TOKEN': csrfToken,
                    },
                    body: payload,
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(data.message || 'Could not update. Please try again.');
                }

                if (form.classList.contains('status-form')) {
                    select.className = `status-select status-${data.status}`;
                } else {
                    select.className = `contact-select${data.contact_method_tone ? ` contact-${data.contact_method_tone}` : ''}`;
                }

                previousValue = select.value;
                previousClass = select.className;
                showToast(data.message || 'Updated.', 'success');
            } catch (error) {
                select.value = previousValue;
                select.className = previousClass;
                showToast(error instanceof Error ? error.message : 'Could not update. Please try again.', 'error');
            } finally {
                select.disabled = false;
            }
        });
    });

    // WhatsApp status toggle: click switches between No WhatsApp (default) and Has WhatsApp
    const WHATSAPP_TOGGLE_CYCLE = ['no', 'yes'];
    const WHATSAPP_TOGGLE_LABELS = {
        no: { text: 'No WhatsApp', title: 'No WhatsApp — click to set Has WhatsApp' },
        yes: { text: 'WhatsApp ✓', title: 'Has WhatsApp — click to set No WhatsApp' },
    };
    document.querySelectorAll('.whatsapp-status-form').forEach((form) => {
        const button = form.querySelector('.whatsapp-toggle');
        const input = form.querySelector('input[name="whatsapp_status"]');
        if (!button || !input) {
            return;
        }

        const paint = (value) => {
            const normalized = value === 'yes' ? 'yes' : 'no';
            input.value = normalized;
            const meta = WHATSAPP_TOGGLE_LABELS[normalized];
            button.className = `whatsapp-toggle wa-${normalized}`;
            button.textContent = meta.text;
            button.title = meta.title;
            button.setAttribute('aria-label', `WhatsApp status: ${meta.text}. ${meta.title}`);
        };

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (button.disabled) {
                return;
            }

            const previous = input.value;
            const next = WHATSAPP_TOGGLE_CYCLE[(WHATSAPP_TOGGLE_CYCLE.indexOf(previous) + 1) % WHATSAPP_TOGGLE_CYCLE.length];
            paint(next);
            button.disabled = true;

            try {
                const response = await window.fetch(form.action, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-CSRF-TOKEN': form.querySelector('input[name="_token"]')?.value || '',
                    },
                    body: new FormData(form),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(data.message || 'Could not update WhatsApp status. Please try again.');
                }

                paint(data.whatsapp_status || '');
                showToast(data.message || 'WhatsApp status updated.', 'success');
            } catch (error) {
                paint(previous);
                showToast(error instanceof Error ? error.message : 'Could not update WhatsApp status. Please try again.', 'error');
            } finally {
                button.disabled = false;
            }
        });
    });

    // Auto-check WhatsApp numbers in batches (WAValidator API through the Laravel backend)
    const autoCheckWhatsAppBtn = document.getElementById('autoCheckWhatsAppBtn');
    if (autoCheckWhatsAppBtn) {
        const autoCheckLabel = document.getElementById('autoCheckWhatsAppLabel');
        const defaultLabel = autoCheckLabel ? autoCheckLabel.textContent : 'Check WhatsApp';
        const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content
            || document.querySelector('#bulk-form input[name="_token"]')?.value
            || '';
        const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

        const setAutoCheckLabel = (text) => {
            if (autoCheckLabel) {
                autoCheckLabel.textContent = text;
            }
        };

        const postAutoCheck = async (payload) => {
            for (let attempt = 0; attempt < 4; attempt += 1) {
                const response = await window.fetch(autoCheckWhatsAppBtn.dataset.url, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-CSRF-TOKEN': csrfToken,
                    },
                    body: JSON.stringify(payload),
                });
                const data = await response.json().catch(() => ({}));

                if (response.status === 429 && data.retry_after) {
                    const waitSeconds = Number(data.retry_after) || 30;
                    if (waitSeconds > 180) {
                        throw new Error(data.message || `Rate limit reached. Try again in ${waitSeconds} seconds.`);
                    }
                    setAutoCheckLabel(`Waiting ${waitSeconds}s (rate limit)…`);
                    await sleep(waitSeconds * 1000);
                    setAutoCheckLabel(defaultLabel);
                    continue;
                }

                if (!response.ok || data.ok === false) {
                    throw new Error(data.message || 'WhatsApp check failed. Please try again.');
                }

                return data;
            }

            throw new Error('WhatsApp checker rate limit reached. Please try again shortly.');
        };

        autoCheckWhatsAppBtn.addEventListener('click', async () => {
            if (autoCheckWhatsAppBtn.disabled) {
                return;
            }

            const selectedIds = Array.from(document.querySelectorAll('[data-row-checkbox]:checked'))
                .map((checkbox) => Number(checkbox.value))
                .filter((value) => Number.isInteger(value) && value > 0);
            const pendingCount = Number(autoCheckWhatsAppBtn.dataset.pending || 0);

            if (selectedIds.length === 0 && pendingCount === 0) {
                showToast('No unchecked phone numbers left. Select rows to re-check them.', 'info');
                return;
            }

            const targetCount = selectedIds.length > 0 ? selectedIds.length : pendingCount;
            const scopeText = selectedIds.length > 0
                ? `${selectedIds.length} selected lead${selectedIds.length === 1 ? '' : 's'}`
                : `${pendingCount} unchecked lead${pendingCount === 1 ? '' : 's'}`;
            if (!window.confirm(`Check WhatsApp for ${scopeText}? Each checked number uses 1 WAValidator credit.`)) {
                return;
            }

            autoCheckWhatsAppBtn.disabled = true;
            let checked = 0;
            let hasWhatsApp = 0;
            let noWhatsApp = 0;
            let skipped = 0;

            const addTotals = (data) => {
                checked += Number(data.checked || 0);
                hasWhatsApp += Number(data.has_whatsapp || 0);
                noWhatsApp += Number(data.no_whatsapp || 0);
                skipped += Number(data.skipped || 0);
            };

            try {
                if (selectedIds.length > 0) {
                    for (let index = 0; index < selectedIds.length; index += 100) {
                        const chunk = selectedIds.slice(index, index + 100);
                        setAutoCheckLabel(`Checking ${Math.min(index + chunk.length, selectedIds.length)}/${selectedIds.length}…`);
                        const data = await postAutoCheck({ ids: chunk });
                        addTotals(data);
                    }
                } else {
                    let remaining = pendingCount;
                    let guard = 0;
                    while (remaining > 0 && guard < 25) {
                        guard += 1;
                        setAutoCheckLabel(`Checking ${checked}/${pendingCount}…`);
                        const data = await postAutoCheck({});
                        addTotals(data);
                        remaining = Number(data.remaining || 0);
                        if (Number(data.checked || 0) === 0 && remaining > 0) {
                            throw new Error(data.message || 'No numbers could be checked right now. Please try again later.');
                        }
                    }
                    if (remaining > 0) {
                        throw new Error('Stopped early — too many batches were needed. Try again to continue checking the remaining leads.');
                    }
                }

                if (checked === 0) {
                    showToast('No numbers were checked — the service returned errors. Try again later.', 'warn');
                    return;
                }

                const summary = `WhatsApp check complete: ${hasWhatsApp} has WhatsApp, ${noWhatsApp} no WhatsApp${skipped > 0 ? `, ${skipped} skipped` : ''}.`;
                showToast(summary, 'success');
                window.setTimeout(() => window.location.reload(), 900);
            } catch (error) {
                const message = error instanceof Error ? error.message : 'WhatsApp check failed. Please try again.';
                showToast(message, 'error');
                window.alert(message);
            } finally {
                autoCheckWhatsAppBtn.disabled = false;
                setAutoCheckLabel(defaultLabel);
            }
        });
    }

    // Confirm destructive forms
    document.querySelectorAll('form[data-confirm]').forEach((form) => {
        form.addEventListener('submit', (event) => {
            if (!window.confirm(form.getAttribute('data-confirm') || 'Are you sure?')) {
                event.preventDefault();
            }
        });
    });

    // Import upload zone
    const uploadZone = document.querySelector('[data-upload-zone]');
    const fileInput = document.querySelector('[data-file-input]');
    const fileLabel = document.querySelector('[data-file-label]');

    if (uploadZone && fileInput) {
        const defaultLabel = fileLabel ? fileLabel.textContent : '';
        const showFile = (file) => {
            if (!file) {
                return;
            }
            uploadZone.classList.add('has-file');
            if (fileLabel) {
                fileLabel.textContent = file.name;
            }
        };

        fileInput.addEventListener('change', () => showFile(fileInput.files && fileInput.files[0]));

        ['dragenter', 'dragover'].forEach((type) => {
            uploadZone.addEventListener(type, (event) => {
                event.preventDefault();
                uploadZone.classList.add('is-dragover');
            });
        });

        ['dragleave', 'dragend'].forEach((type) => {
            uploadZone.addEventListener(type, () => uploadZone.classList.remove('is-dragover'));
        });

        uploadZone.addEventListener('drop', (event) => {
            event.preventDefault();
            uploadZone.classList.remove('is-dragover');
            const files = event.dataTransfer && event.dataTransfer.files;
            if (files && files.length > 0) {
                try {
                    const transfer = new DataTransfer();
                    transfer.items.add(files[0]);
                    fileInput.files = transfer.files;
                } catch (error) {
                    /* Older browsers: fall back to the regular file picker. */
                }
                showFile(files[0]);
            }
        });

        window.addEventListener('pageshow', () => {
            if (!fileInput.files || fileInput.files.length === 0) {
                uploadZone.classList.remove('has-file');
                if (fileLabel) {
                    fileLabel.textContent = defaultLabel;
                }
            }
        });
    }

    // Leads: select all, bulk toolbar, selected export
    const bulkForm = document.querySelector('[data-bulk-form]');
    if (bulkForm) {
        const selectAll = document.querySelector('[data-select-all]');
        const checkboxes = Array.from(document.querySelectorAll('[data-row-checkbox]'));
        const selectedCount = bulkForm.querySelector('[data-selected-count]');
        const exportButtons = Array.from(bulkForm.querySelectorAll('[data-export-selected]'));
        const actionSelect = bulkForm.querySelector('select[name="action"]');

        const checkedBoxes = () => checkboxes.filter((box) => box.checked);

        const syncBulkState = () => {
            const count = checkedBoxes().length;
            if (selectedCount) {
                selectedCount.textContent = String(count);
            }
            exportButtons.forEach((button) => {
                button.disabled = count === 0;
            });
            if (selectAll) {
                selectAll.checked = count > 0 && count === checkboxes.length;
                selectAll.indeterminate = count > 0 && count < checkboxes.length;
            }
            checkboxes.forEach((box) => {
                const row = box.closest('tr');
                if (row) {
                    row.classList.toggle('is-selected', box.checked);
                }
            });
        };

        if (selectAll) {
            selectAll.addEventListener('change', () => {
                checkboxes.forEach((box) => {
                    box.checked = selectAll.checked;
                });
                syncBulkState();
            });
        }

        checkboxes.forEach((box) => box.addEventListener('change', syncBulkState));

        bulkForm.addEventListener('submit', (event) => {
            const submitter = event.submitter || null;
            const isExport = submitter && submitter.hasAttribute('data-export-selected');

            if (isExport) {
                if (checkedBoxes().length === 0) {
                    event.preventDefault();
                }
                return;
            }

            if (checkedBoxes().length === 0) {
                event.preventDefault();
                window.alert('Select at least one lead first.');
                return;
            }

            const action = actionSelect ? actionSelect.value : '';
            if (!action) {
                event.preventDefault();
                window.alert('Choose a bulk action.');
                return;
            }

            const tagSelect = bulkForm.querySelector('select[name="tag_id"]');
            if ((action === 'add_tag' || action === 'remove_tag') && tagSelect && !tagSelect.value) {
                event.preventDefault();
                window.alert('Choose a tag for the add/remove tag action.');
                return;
            }

            if (action === 'delete') {
                const count = checkedBoxes().length;
                if (!window.confirm('Delete ' + count + ' selected lead' + (count === 1 ? '' : 's') + '? This also removes their notes and tags.')) {
                    event.preventDefault();
                }
            }
        });

        syncBulkState();
    }
})();
