import React from 'react';
import { parseInlineTokens, parseMarkdownBlocks } from '../utils/markdownParser';
import { inferColumnMeta } from '../utils/tableFormat';

function InlineContent({ text }) {
  const tokens = parseInlineTokens(text);
  return tokens.map((tok, idx) => {
    if (tok.type === 'bold') {
      return (
        <strong key={idx} style={{ color: 'var(--text-primary)', fontWeight: 700 }}>
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return <em key={idx}>{tok.value}</em>;
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          style={{
            padding: '1px 6px',
            margin: '0 2px',
            borderRadius: '4px',
            fontSize: '0.82em',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            background: 'rgba(var(--accent-secondary-rgb, 99, 102, 241), 0.1)',
            color: 'var(--accent-secondary)',
            fontWeight: 600,
          }}
        >
          {tok.value}
        </code>
      );
    }
    if (tok.type === 'link') {
      return (
        <a
          key={idx}
          href={tok.href}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--accent-color)', textDecoration: 'underline' }}
        >
          {tok.label}
        </a>
      );
    }
    return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
  });
}

/**
 * 机构研报风格 Markdown 渲染组件（用于 AI 投顾分析报告）。
 */
export default function MarkdownReport({ content }) {
  const blocks = React.useMemo(() => parseMarkdownBlocks(content), [content]);

  if (!blocks.length) return null;

  return (
    <div
      style={{
        background: 'var(--surface-subtle)',
        padding: '20px 24px',
        borderRadius: '8px',
        border: '1px solid var(--border-subtle)',
        fontSize: '0.88rem',
        lineHeight: '1.75',
        color: 'var(--text-primary)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          const isMajor = block.level <= 3;
          return (
            <div
              key={idx}
              style={{
                marginTop: idx === 0 ? 0 : isMajor ? '10px' : '4px',
                paddingBottom: isMajor ? '6px' : 0,
                paddingLeft: isMajor ? '10px' : 0,
                borderLeft: isMajor ? '3px solid var(--accent-secondary)' : 'none',
                borderBottom: isMajor ? '1px solid var(--border-subtle)' : 'none',
                fontSize: block.level <= 2 ? '1.05rem' : block.level === 3 ? '0.96rem' : '0.9rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
                letterSpacing: '0.01em',
              }}
            >
              <InlineContent text={block.text} />
            </div>
          );
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={idx}
              style={{
                border: 'none',
                borderTop: '1px solid var(--border-subtle)',
                margin: '6px 0',
              }}
            />
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              style={{
                margin: '4px 0',
                padding: '10px 14px',
                borderLeft: '3px solid var(--accent-color)',
                background: 'rgba(var(--accent-color-rgb, 16, 185, 129), 0.06)',
                borderRadius: '0 6px 6px 0',
                color: 'var(--text-secondary)',
                fontSize: '0.86rem',
              }}
            >
              <InlineContent text={block.text} />
            </blockquote>
          );
        }

        if (block.type === 'table') {
          const colMeta = inferColumnMeta(block.headers, block.rows);
          const colClass = (meta) =>
            meta.isNumeric ? 'fis-col-num' : meta.align === 'center' ? 'fis-col-center' : 'fis-col-text';
          return (
            <div key={idx} className="fis-report-table-wrap">
              <table className="fis-report-table">
                <thead>
                  <tr>
                    {block.headers.map((h, hIdx) => {
                      const meta = colMeta[hIdx] || { align: 'left', isNumeric: false };
                      return (
                        <th key={hIdx} className={colClass(meta)}>
                          <InlineContent text={h} />
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {block.headers.map((_, cIdx) => {
                        const meta = colMeta[cIdx] || { align: 'left', isNumeric: false };
                        return (
                          <td
                            key={cIdx}
                            className={colClass(meta)}
                            style={cIdx === 0 ? { fontWeight: 600 } : undefined}
                          >
                            <InlineContent text={row[cIdx] ?? ''} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'list') {
          const Tag = block.ordered ? 'ol' : 'ul';
          return (
            <Tag
              key={idx}
              style={{
                margin: '2px 0',
                paddingLeft: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              {block.items.map((item, itemIdx) => (
                <li
                  key={itemIdx}
                  style={{
                    listStyleType: block.ordered ? 'decimal' : 'disc',
                    color: 'var(--text-primary)',
                  }}
                >
                  <InlineContent text={item.text} />
                  {item.children && item.children.length > 0 && (
                    <ul
                      style={{
                        margin: '6px 0 2px',
                        paddingLeft: '18px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                      }}
                    >
                      {item.children.map((sub, subIdx) => (
                        <li
                          key={subIdx}
                          style={{
                            listStyleType: 'circle',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <InlineContent text={sub} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </Tag>
          );
        }

        return (
          <p key={idx} style={{ margin: 0, color: 'var(--text-primary)' }}>
            <InlineContent text={block.text} />
          </p>
        );
      })}
    </div>
  );
}
