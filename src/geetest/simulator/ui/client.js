(() => {
    const paths = {
        submit: '/submit',
        cancel: '/cancel',
        refresh: '/refresh',
        progress: '/progress',
    };
    const token = new URLSearchParams(window.location.search).get('token') ?? '';
    let pic = new URLSearchParams(window.location.search).get('pic') ?? '';
    const points = [];
    let finished = false;
    let submitting = false;

    const bigItem = document.querySelector('.geetest_big_item');
    const itemWrap = document.querySelector('.geetest_item_wrap');
    const tipImg = document.querySelector('.geetest_tip_img');
    const commit = document.querySelector('.geetest_commit');
    const close = document.querySelector('.geetest_close');
    const refresh = document.querySelector('.geetest_refresh');

    const withToken = (path) => `${path}?token=${encodeURIComponent(token)}`;
    const createImageUrl = () =>
        pic.startsWith('http') ? pic : `https://static.geetest.com${pic}`;

    function postJson(path, payload, keepalive = false) {
        return fetch(withToken(path), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            keepalive,
        });
    }

    function setImage() {
        const imageUrl = createImageUrl();
        if (itemWrap) {
            itemWrap.style.backgroundImage = `url("${imageUrl}")`;
        }
        if (tipImg) {
            tipImg.style.backgroundImage = `url("${imageUrl}")`;
        }
    }

    function report(payload) {
        postJson(paths.progress, payload, true).catch(() => {});
    }

    function setCommitEnabled(enabled) {
        if (!commit) {
            return;
        }

        commit.classList.toggle('geetest_disable', !enabled || submitting);
        commit.setAttribute('aria-disabled', enabled && !submitting ? 'false' : 'true');
    }

    function renderMarks() {
        if (!bigItem) {
            return;
        }

        for (const mark of bigItem.querySelectorAll('.geetest_big_mark')) {
            mark.remove();
        }

        points.forEach(([x, y], index) => {
            const mark = document.createElement('div');
            mark.className = 'geetest_big_mark geetest_mark_show';
            mark.style.left = `${(x * 100).toFixed(4)}%`;
            mark.style.top = `${(y * 100).toFixed(4)}%`;

            const number = document.createElement('div');
            number.className = 'geetest_mark_no';
            number.textContent = String(index + 1);
            mark.append(number);
            bigItem.append(mark);
        });

        setCommitEnabled(points.length > 0);
    }

    function removePoint(index) {
        const removed = points.splice(index, 1)[0];
        renderMarks();
        report({ type: 'point_remove', point: removed, count: points.length });
    }

    function addPoint(point) {
        points.push(point);
        renderMarks();
        report({ type: 'point_add', point, count: points.length });
    }

    function clearPoints() {
        points.length = 0;
        renderMarks();
    }

    async function refreshImage(allowSubmitting = false) {
        if ((!allowSubmitting && submitting) || finished) {
            return;
        }

        const response = await postJson(paths.refresh, {});
        if (!response.ok) {
            return;
        }

        const payload = await response.json();
        if (typeof payload.pic === 'string') {
            pic = payload.pic;
            clearPoints();
            setImage();
        }
    }

    async function cancel() {
        if (finished) {
            return;
        }

        finished = true;
        await fetch(withToken(paths.cancel), { method: 'POST' }).catch(() => {});
        window.close();
    }

    async function submit() {
        if (submitting || points.length === 0) {
            return;
        }

        submitting = true;
        setCommitEnabled(false);
        try {
            const response = await postJson(paths.submit, { points });
            if (response.ok) {
                finished = true;
                window.close();
                return;
            }
            await refreshImage(true);
        } finally {
            if (!finished) {
                submitting = false;
                setCommitEnabled(points.length > 0);
            }
        }
    }

    setImage();

    bigItem?.addEventListener('click', (event) => {
        if (submitting) {
            return;
        }

        const rect = bigItem.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;
        if (x < 0 || x > 1 || y < 0 || y > 1) {
            return;
        }

        const pixelX = x * 344;
        const pixelY = y * 344;
        for (const [index, [pointX, pointY]] of points.entries()) {
            if (Math.hypot(pixelX - pointX * 344, pixelY - pointY * 344) < 14) {
                removePoint(index);
                return;
            }
        }

        addPoint([x, y]);
    });

    commit?.addEventListener('click', (event) => {
        event.preventDefault();
        void submit();
    });

    close?.addEventListener('click', (event) => {
        event.preventDefault();
        void cancel();
    });

    refresh?.addEventListener('click', (event) => {
        event.preventDefault();
        void refreshImage();
    });

    window.addEventListener('pagehide', () => {
        if (finished) {
            return;
        }

        finished = true;
        if (points.length > 0) {
            navigator.sendBeacon(withToken(paths.submit), JSON.stringify({ points }));
        }
    });

    renderMarks();
    report({ type: 'ready' });
})();
