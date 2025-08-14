import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';

let view: EditorView;
let currentFilePath: string | null = null;

function renderFileTree(treeNodes: any[], parentElement: HTMLElement): HTMLUListElement {
    const ul = document.createElement('ul');
    for (const node of treeNodes) {
        const li = document.createElement('li');
        li.dataset.path = node.path;
        const span = document.createElement('span');
        span.textContent = node.name;
        li.appendChild(span);

        if (node.type === 'directory') {
            li.classList.add('directory');
            if (node.children && node.children.length > 0) {
                li.classList.add('collapsed');
                const subUl = renderFileTree(node.children, li);
                subUl.style.display = 'none';
            }
        } else {
            li.classList.add('file');
        }
        ul.appendChild(li);
    }
    parentElement.appendChild(ul);
    return ul;
}


// --- Go to Definition and Underline Feature ---

const setLinkRange = StateEffect.define<[number, number] | null>();

const linkRangeField = StateField.define<[number, number] | null>({
  create: () => null,
  update(value, tr) {
    for (let e of tr.effects) {
      if (e.is(setLinkRange)) value = e.value;
    }
    if (tr.docChanged && value) {
        const from = tr.changes.mapPos(value[0]);
        const to = tr.changes.mapPos(value[1]);
        if (from === null || to === null) value = null;
        else value = [from, to];
    }
    return value;
  }
});

const underlineMark = Decoration.mark({ class: "cm-link" });

function getLinkAt(pos: number, view: EditorView): [number, number] | null {
    const line = view.state.doc.lineAt(pos);
    const lineText = line.text;
    const importRegex = /(?:import|from|require\s*\()\s*['"]((?:\.\/|\.\.\/|\/)[^'"]+)['"]/g;
    let match;
    while ((match = importRegex.exec(lineText)) !== null) {
        const path = match[1];
        const start = line.from + match.index + match[0].indexOf(path);
        const end = start + path.length;
        if (pos >= start && pos <= end) {
            return [start, end];
        }
    }
    return null;
}

const linkUnderlinePlugin = ViewPlugin.fromClass(class {
    isCtrlDown = false;
    lastMousePos: {x: number, y: number} | null = null;

    constructor(readonly view: EditorView) {
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        this.onMouseMove = this.onMouseMove.bind(this);
        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
        this.view.dom.addEventListener("mousemove", this.onMouseMove);
        this.view.dom.addEventListener("mouseleave", () => {
             this.view.dispatch({ effects: setLinkRange.of(null) });
        });
    }

    destroy() {
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
        this.view.dom.removeEventListener("mousemove", this.onMouseMove);
    }

    onKeyDown(event: KeyboardEvent) {
        if ((event.ctrlKey || event.metaKey) && !this.isCtrlDown) {
            this.isCtrlDown = true;
            if (this.lastMousePos) this.updateUnderline(this.lastMousePos);
        }
    }

    onKeyUp(event: KeyboardEvent) {
        if (!event.ctrlKey && !event.metaKey && this.isCtrlDown) {
            this.isCtrlDown = false;
            this.view.dispatch({ effects: setLinkRange.of(null) });
        }
    }

    onMouseMove(event: MouseEvent) {
        this.lastMousePos = { x: event.clientX, y: event.clientY };
        if (this.isCtrlDown) {
            this.updateUnderline(this.lastMousePos);
        }
    }

    updateUnderline(mousePos: {x: number, y: number}) {
        const pos = this.view.posAtCoords(mousePos);
        const linkRange = pos === null ? null : getLinkAt(pos, this.view);
        const currentRange = this.view.state.field(linkRangeField);

        if (linkRange) {
            if (!currentRange || currentRange[0] !== linkRange[0]) {
                this.view.dispatch({ effects: setLinkRange.of(linkRange) });
            }
        } else {
            if (currentRange) {
                this.view.dispatch({ effects: setLinkRange.of(null) });
            }
        }
    }
}, {
    decorations: (v) => {
        const range = v.view.state.field(linkRangeField);
        return range ? Decoration.set([underlineMark.range(range[0], range[1])]) : Decoration.none;
    }
});

const goToDefinitionOnClick = EditorView.domEventHandlers({
    mousedown(event, view) {
        if (!event.ctrlKey && !event.metaKey) return;
        const range = view.state.field(linkRangeField);
        if (range) {
            event.preventDefault();
            if (currentFilePath) {
                const path = view.state.doc.sliceString(range[0], range[1]);
                (window as any).electronAPI.resolveAndOpenFile(currentFilePath, path);
            }
        }
    }
});

const goToDefinition = [
    linkRangeField,
    linkUnderlinePlugin,
    goToDefinitionOnClick
];


window.addEventListener('DOMContentLoaded', () => {
    const fileTreeContainer = document.querySelector<HTMLDivElement>('#file-tree');
    const editorParent = document.querySelector('#editor');
    const outputEl = document.querySelector<HTMLPreElement>('#output');
    const openBtn = document.querySelector<HTMLButtonElement>('#openBtn');
    const saveBtn = document.querySelector<HTMLButtonElement>('#saveBtn');
    const runBtn = document.querySelector<HTMLButtonElement>('#runBtn');

    // Initial directory load
    (window as any).electronAPI.readDirectory('.').then((tree: any) => {
        if (fileTreeContainer && tree) {
            renderFileTree(tree, fileTreeContainer);
        }
    }).catch((error: any) => {
        console.error('Error loading file tree:', error);
    });

    // Handle clicks in the file tree
    fileTreeContainer?.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const li = target.closest('li');
        if (li && li.dataset.path) {
            if (li.classList.contains('file')) {
                (window as any).electronAPI.openFileByPath(li.dataset.path);
            } else if (li.classList.contains('directory')) {
                const subUl = li.querySelector('ul');
                if (subUl) {
                    if (li.classList.toggle('collapsed')) {
                        subUl.style.display = 'none';
                    } else {
                        subUl.style.display = 'block';
                    }
                }
            }
        }
    });

    const editorExtensions = [
        keymap.of(defaultKeymap),
        javascript(),
        oneDark,
        goToDefinition
    ];

    if (editorParent) {
        const startState = EditorState.create({
            doc: '// Select a file from the tree on the left to begin editing.\n',
            extensions: editorExtensions,
        });

        view = new EditorView({
            state: startState,
            parent: editorParent,
        });

        openBtn?.addEventListener('click', async () => {
            await (window as any).electronAPI.openFile();
        });

        saveBtn?.addEventListener('click', async () => {
            const content = view.state.doc.toString();
            const filePath = await (window as any).electronAPI.saveFile(content);
            if (filePath) {
                if (outputEl) outputEl.textContent = `File saved to ${filePath}`;
            }
        });

        runBtn?.addEventListener('click', async () => {
            const code = view.state.doc.toString();
            if (outputEl) outputEl.textContent = "Running code...";
            const result = await (window as any).electronAPI.runCode(code);
            if (outputEl) outputEl.textContent = result;
        });

        (window as any).electronAPI.onFileOpened(({ filePath, content }: { filePath: string, content: string }) => {
            currentFilePath = filePath;
            view.setState(EditorState.create({
                doc: content,
                extensions: editorExtensions
            }));
            if (outputEl) outputEl.textContent = `Opened ${filePath}`;
        });

        (window as any).electronAPI.onTriggerSave(() => {
            saveBtn?.click();
        });

        (window as any).electronAPI.onTriggerRun(() => {
            runBtn?.click();
        });

        const resizer = document.getElementById('resizer');
        const fileTree = document.getElementById('file-tree');

        if (resizer && fileTree) {
            let isResizing = false;
            let startX: number;
            let startWidth: number;

            resizer.addEventListener('mousedown', (e) => {
                e.preventDefault();
                isResizing = true;
                startX = e.clientX;
                startWidth = fileTree.offsetWidth;
                document.body.style.cursor = 'col-resize';
                document.body.style.userSelect = 'none';

                document.addEventListener('mousemove', handleMouseMove);
                document.addEventListener('mouseup', () => {
                    isResizing = false;
                    document.removeEventListener('mousemove', handleMouseMove);
                    document.body.style.cursor = 'default';
                    document.body.style.userSelect = 'auto';
                }, { once: true });
            });

            const handleMouseMove = (e: MouseEvent) => {
                if (!isResizing) return;
                const dx = e.clientX - startX;
                const newWidth = startWidth + dx;
                if (newWidth > 50 && newWidth < window.innerWidth - 50) {
                    fileTree.style.width = `${newWidth}px`;
                }
            };
        }

    } else {
        console.error('Could not find editor element #editor');
    }
});
