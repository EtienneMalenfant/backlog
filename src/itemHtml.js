import MarkdownIt from 'markdown-it';
import 'autolink-js';

const md = new MarkdownIt({
  breaks: true
});

// The text of an item as HTML: Markdown, with bare web addresses shortened to their site.
export function itemHtml (text) {
  return md.render(text).autoLink({
    callback: function (url) {
      return `<span class='link' title="${url}">${url.split('/')[2]}</span>`;
    }
  });
}
