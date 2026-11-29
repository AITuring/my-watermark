import type { Plugin } from 'vite';
export function ocrOfflineManifest(): Plugin {
    return {
        name: 'ocr-offline-manifest',
        generateBundle(_, bundle) {
            const files = new Set<string>();
            const visit = (name: string, dynamic: boolean) => {
                const chunk = bundle[name];
                if (!chunk || chunk.type !== 'chunk') return;
                if (files.has('/' + name)) return;
                files.add('/' + name);
                for (const file of chunk.viteMetadata?.importedCss || []) files.add('/' + file);
                for (const file of chunk.imports) visit(file, dynamic);
                if (dynamic) for (const file of chunk.dynamicImports) visit(file, true);
            };
            for (const chunk of Object.values(bundle)) {
                if (chunk.type !== 'chunk') continue;
                if (chunk.isEntry) visit(chunk.fileName, false);
            }
            // Traverse OCR's lazy engine/ZIP/decoder imports, without warming unrelated routes.
            for (const chunk of Object.values(bundle)) {
                if (chunk.type === 'chunk' && chunk.moduleIds.some(id => id.includes('/src/pages/ocr/'))) {
                    files.delete('/' + chunk.fileName);
                    visit(chunk.fileName, true);
                }
            }
            this.emitFile({ type: 'asset', fileName: 'ocr-offline-manifest.json', source: JSON.stringify([...files]) });
        },
    };
}
