const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');

marked.setOptions({
    gfm: true,
    breaks: true
});

function renderMarkdown(markdown) {
    const source = typeof markdown === 'string' ? markdown : '';
    const rendered = marked.parse(source);
    return sanitizeHtml(rendered, {
        allowedTags: [
            'p', 'br', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em',
            'del', 'code', 'pre', 'blockquote', 'a', 'hr'
        ],
        allowedAttributes: {
            a: ['href', 'title', 'target', 'rel']
        },
        allowedSchemes: ['http', 'https', 'mailto'],
        allowProtocolRelative: false,
        transformTags: {
            a: (tagName, attribs) => ({
                tagName,
                attribs: {
                    ...attribs,
                    target: '_blank',
                    rel: 'noopener noreferrer'
                }
            })
        }
    });
}

module.exports = { renderMarkdown };
