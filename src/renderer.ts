import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';

let view: EditorView;

function renderFileTree(treeNodes: any[], parentElement: HTMLElement) {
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
                renderFileTree(node.children, li);
            }
        } else {
            li.classList.add('file');
        }
        ul.appendChild(li);
    }
    parentElement.appendChild(ul);
}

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
            }
        }
    });

    if (editorParent) {
        const startState = EditorState.create({
            doc: '// Select a file from the tree on the left to begin editing.\n',
            extensions: [
                keymap.of(defaultKeymap),
                javascript(),
                oneDark,
            ],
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
            view.dispatch({
                changes: { from: 0, to: view.state.doc.length, insert: content }
            });
            if (outputEl) outputEl.textContent = `Opened ${filePath}`;
        });

        (window as any).electronAPI.onTriggerSave(() => {
            saveBtn?.click();
        });

        (window as any).electronAPI.onTriggerRun(() => {
            runBtn?.click();
        });

    } else {
        console.error('Could not find editor element #editor');
    }
});


