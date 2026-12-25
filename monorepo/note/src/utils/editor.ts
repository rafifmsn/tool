/**
 * Editor — CodeMirror 6 instance with Markdown editing.
 */

import { EditorView, basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { oneDark } from "@codemirror/theme-one-dark";
import { keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";

export class Editor {
  private view: EditorView;
  private onSave: ((content: string) => void) | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private onChange: ((content: string) => void) | null = null;
  private _unsaved = false;

  constructor(container: HTMLElement, initialContent = "") {
    const startState = EditorState.create({
      doc: initialContent,
      extensions: [
        basicSetup,
        markdown({ base: markdownLanguage }),
        oneDark,
        keymap.of([indentWithTab]),
        EditorView.lineWrapping,
        EditorView.theme({
          "&": {
            fontSize: "13px",
            height: "100%",
            backgroundColor: "var(--card)",
            color: "var(--foreground)",
          },
          ".cm-scroller": {
            fontFamily: "var(--font-mono)",
          },
          ".cm-gutters": {
            backgroundColor: "var(--card)",
            borderRight: "1px solid var(--border)",
            color: "var(--muted-foreground)",
          },
          ".cm-activeLineGutter": {
            backgroundColor: "rgba(255, 255, 255, 0.06)",
            color: "var(--syntax-string)",
          },
          ".cm-activeLine": {
            backgroundColor: "rgba(255, 255, 255, 0.04)",
          },
          ".cm-cursor": {
            borderLeftColor: "var(--syntax-function)",
          },
          "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
            {
              backgroundColor:
                "color-mix(in oklch, var(--primary) 22%, transparent) !important",
            },
          ".cm-content": {
            caretColor: "var(--foreground)",
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            this._unsaved = true;
            const content = update.state.doc.toString();
            this.onChange?.(content);
            this.scheduleSave(content);
          }
        }),
      ],
    });

    this.view = new EditorView({
      state: startState,
      parent: container,
    });
  }

  setContent(content: string) {
    const current = this.view.state.doc.toString();
    if (current !== content) {
      this.view.dispatch({
        changes: {
          from: 0,
          to: current.length,
          insert: content,
        },
      });
    }
  }

  getContent(): string {
    return this.view.state.doc.toString();
  }

  setOnChange(cb: (content: string) => void) {
    this.onChange = cb;
  }

  setOnSave(cb: (content: string) => void) {
    this.onSave = cb;
  }

  get unsaved(): boolean {
    return this._unsaved;
  }

  set unsaved(val: boolean) {
    this._unsaved = val;
  }

  private scheduleSave(content: string) {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.onSave?.(content);
      this._unsaved = false;
    }, 500);
  }

  destroy() {
    this.view.destroy();
  }

  focus() {
    this.view.focus();
  }
}
