let adminBlogPosts = [];
let blogPreviewTimer = null;
let blogPreviewObjectUrl = '';

function formatAdminBlogDate(value) {
    if (!value) return 'Sense data';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('ca-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(date);
}

function toDateTimeLocal(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
}

async function loadAdminBlogPosts() {
    try {
        const response = await apiRequest('/admin/api/blog-posts');
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'No s’han pogut carregar les entrades');
        adminBlogPosts = Array.isArray(data.posts) ? data.posts : [];
        renderAdminBlogPosts();
    } catch (error) {
        showMessage(error.message, 'error');
    }
}

function renderAdminBlogPosts() {
    const container = document.getElementById('blogPostsList');
    if (!container) return;
    if (!adminBlogPosts.length) {
        container.innerHTML = '<p>Encara no hi ha cap entrada.</p>';
        return;
    }
    container.innerHTML = adminBlogPosts.map((post) => `
        <div class="tour-item" style="display:flex; gap:12px; align-items:center; flex-wrap:wrap;">
            ${post.image ? `<img src="${escapeHtml(post.image)}" alt="" style="width:72px;height:54px;object-fit:cover;">` : ''}
            <div style="min-width:180px;flex:1;">
                <strong>${escapeHtml(post.title)}</strong><br>
                <span>${escapeHtml(post.author)}</span> ·
                <span>${escapeHtml(formatAdminBlogDate(post.publishedAt))}</span>
                ${post.published ? '' : '<span> · Esborrany</span>'}
            </div>
            <button type="button" onclick="editAdminBlogPost(${post.id})">Editar</button>
            <button type="button" class="delete-btn" onclick="deleteAdminBlogPost(${post.id})">Eliminar</button>
        </div>
    `).join('');
}

function clearBlogImagePreview() {
    if (blogPreviewObjectUrl) {
        URL.revokeObjectURL(blogPreviewObjectUrl);
        blogPreviewObjectUrl = '';
    }
    const preview = document.getElementById('blogImagePreview');
    if (preview) {
        preview.removeAttribute('src');
        preview.style.display = 'none';
    }
}

function setBlogImagePreview(src) {
    const preview = document.getElementById('blogImagePreview');
    if (!preview) return;
    if (!src) {
        clearBlogImagePreview();
        return;
    }
    preview.src = src;
    preview.style.display = 'block';
}

function resetBlogForm() {
    document.getElementById('blogForm').reset();
    document.getElementById('blogIdInput').value = '';
    document.getElementById('saveBlogBtn').textContent = 'Crear entrada';
    document.getElementById('blogRemoveImageRow').style.display = 'none';
    clearBlogImagePreview();
    document.getElementById('blogMarkdownPreview').textContent = 'La previsualització apareixerà aquí.';
}

function editAdminBlogPost(id) {
    const post = adminBlogPosts.find((item) => item.id === id);
    if (!post) return;
    document.getElementById('blogIdInput').value = post.id;
    document.getElementById('blogTitleInput').value = post.title || '';
    document.getElementById('blogAuthorInput').value = post.author || '';
    document.getElementById('blogBodyInput').value = post.body || '';
    document.getElementById('blogPublishedInput').checked = Boolean(post.published);
    document.getElementById('blogPublishedAtInput').value = toDateTimeLocal(post.publishedAt);
    document.getElementById('blogImageInput').value = '';
    document.getElementById('blogRemoveImageInput').checked = false;
    document.getElementById('blogRemoveImageRow').style.display = post.image ? 'block' : 'none';
    setBlogImagePreview(post.image || '');
    document.getElementById('saveBlogBtn').textContent = 'Actualitzar entrada';
    requestBlogPreview();
    document.getElementById('blogForm').scrollIntoView({ behavior: 'smooth' });
}

async function saveAdminBlogPost() {
    const id = document.getElementById('blogIdInput').value;
    const title = document.getElementById('blogTitleInput').value.trim();
    const author = document.getElementById('blogAuthorInput').value.trim();
    const body = document.getElementById('blogBodyInput').value.trim();
    if (!title || !author || !body) {
        showMessage('El títol, l’autor i el contingut són obligatoris', 'error');
        return;
    }

    const formData = new FormData();
    formData.append('title', title);
    formData.append('author', author);
    formData.append('body', body);
    formData.append('published', String(document.getElementById('blogPublishedInput').checked));
    const publishedAt = document.getElementById('blogPublishedAtInput').value;
    if (publishedAt) formData.append('publishedAt', new Date(publishedAt).toISOString());
    const image = document.getElementById('blogImageInput').files[0];
    if (image) formData.append('image', image);
    if (id) {
        formData.append('removeImage', String(document.getElementById('blogRemoveImageInput').checked));
    }

    const button = document.getElementById('saveBlogBtn');
    button.disabled = true;
    try {
        const response = await apiRequest(
            id ? `/admin/api/blog-posts/${id}` : '/admin/api/blog-posts',
            { method: id ? 'PUT' : 'POST', body: formData }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'No s’ha pogut desar l’entrada');
        showMessage(id ? 'Entrada actualitzada' : 'Entrada creada');
        resetBlogForm();
        await loadAdminBlogPosts();
    } catch (error) {
        showMessage(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

async function deleteAdminBlogPost(id) {
    if (!confirm('Segur que vols eliminar aquesta entrada i la seva imatge?')) return;
    try {
        const response = await apiRequest(`/admin/api/blog-posts/${id}`, { method: 'DELETE' });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'No s’ha pogut eliminar l’entrada');
        showMessage('Entrada eliminada');
        if (String(id) === document.getElementById('blogIdInput').value) resetBlogForm();
        await loadAdminBlogPosts();
    } catch (error) {
        showMessage(error.message, 'error');
    }
}

async function updateBlogPreview() {
    const preview = document.getElementById('blogMarkdownPreview');
    const body = document.getElementById('blogBodyInput').value;
    if (!body.trim()) {
        preview.textContent = 'La previsualització apareixerà aquí.';
        return;
    }
    try {
        const response = await apiRequest('/admin/api/blog-posts/preview', {
            method: 'POST',
            body: JSON.stringify({ body })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Error de previsualització');
        preview.innerHTML = data.bodyHtml;
    } catch (error) {
        preview.textContent = error.message;
    }
}

function requestBlogPreview() {
    clearTimeout(blogPreviewTimer);
    blogPreviewTimer = setTimeout(updateBlogPreview, 350);
}

function applyMarkdownFormat(action) {
    const textarea = document.getElementById('blogBodyInput');
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = textarea.value.slice(start, end);
    const formats = {
        bold: [`**${selected || 'text'}**`, 2, selected ? 2 + selected.length : 6],
        italic: [`*${selected || 'text'}*`, 1, selected ? 1 + selected.length : 5],
        heading: [`## ${selected || 'Títol'}`, 3, selected ? 3 + selected.length : 8],
        link: [`[${selected || 'text'}](https://)`, 1, selected ? 1 + selected.length : 5],
        list: [`- ${selected || 'element'}`, 2, selected ? 2 + selected.length : 9],
        quote: [`> ${selected || 'citació'}`, 2, selected ? 2 + selected.length : 9],
        code: [`\`${selected || 'codi'}\``, 1, selected ? 1 + selected.length : 5]
    };
    const format = formats[action];
    if (!format) return;
    textarea.setRangeText(format[0], start, end, 'end');
    textarea.focus();
    textarea.setSelectionRange(start + format[1], start + format[2]);
    requestBlogPreview();
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('saveBlogBtn')?.addEventListener('click', saveAdminBlogPost);
    document.getElementById('cancelBlogBtn')?.addEventListener('click', resetBlogForm);
    document.getElementById('blogBodyInput')?.addEventListener('input', requestBlogPreview);
    document.getElementById('blogEditorToolbar')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-markdown]');
        if (button) applyMarkdownFormat(button.dataset.markdown);
    });
    document.getElementById('blogImageInput')?.addEventListener('change', (event) => {
        const file = event.target.files[0];
        if (!file) return;
        clearBlogImagePreview();
        blogPreviewObjectUrl = URL.createObjectURL(file);
        setBlogImagePreview(blogPreviewObjectUrl);
        document.getElementById('blogRemoveImageInput').checked = false;
    });
    document.getElementById('blogRemoveImageInput')?.addEventListener('change', (event) => {
        if (event.target.checked) clearBlogImagePreview();
        else {
            const id = Number(document.getElementById('blogIdInput').value);
            const post = adminBlogPosts.find((item) => item.id === id);
            setBlogImagePreview(post?.image || '');
        }
    });
    document.querySelector('[data-view="view-blog"]')?.addEventListener('click', loadAdminBlogPosts);
});
