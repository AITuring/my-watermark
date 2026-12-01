import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ stdin: { contents: `export * from './src/pages/photo-exif/actions/item-actions'; export * from './src/pages/photo-exif/missing-info'; export { applyEditableToExif, applySourceMetadataToItem, bindDirectoryEntriesToItems, createEmptyExifObject, editableGpsToPoint, isPhotoExifImageName, listDirectoryImageEntries, buildPhotoExifItemsSequentially, shouldUseOriginalPreview } from './src/pages/photo-exif/utils'; export { EMPTY_EDITABLE, EMPTY_GPS, DEFAULT_IMPORT_SCOPE_SELECTION } from './src/pages/photo-exif/constants';`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'esm', packages: 'external', alias: { '@': './src' } });
// Resolve external dependencies relative to this project's scripts directory.
const { writeFile, unlink } = await import('node:fs/promises');
const path = new URL('./.photo-exif-test-bundle.mjs', import.meta.url);
await writeFile(path, result.outputFiles[0].text);
try {
    const m = await import(path.href);
    const item = (fields = {}, gps = m.EMPTY_GPS) => ({ canWriteExif: true, editableCurrent: { ...m.EMPTY_EDITABLE, ...fields }, editableOriginal: { ...m.EMPTY_EDITABLE, ...fields }, gpsOriginal: { ...gps }, gpsCurrent: { ...gps }, summary: {} });
    const existing = item({ artist: '原作者', model: '原相机' }, { enabled: true, lat: '0', lng: '0', locationName: '' });
    const missing = item({ artist: '  ' });
    const values = { ...m.EMPTY_EDITABLE, artist: '新作者', model: '新相机' };
    const gps = { enabled: true, lat: '30', lng: '120', locationName: '地点' };
    let r = m.applyBatchChangesToItems([existing, missing], values, gps, true, null);
    assert.equal(r.affected, 1);
    assert.equal(r.nextItems[0], existing);
    assert.equal(r.nextItems[1].editableCurrent.model, '新相机');
    assert.equal(Number(r.nextItems[1].gpsCurrent.lat), 30);
    r = m.applyBatchChangesToItems([existing], values, m.EMPTY_GPS, false, null, false);
    assert.equal(r.nextItems[0].editableCurrent.model, '新相机');
    assert.equal(r.nextItems[0].gpsCurrent.lat, '0');
    r = m.applyBatchChangesToItems([existing], m.EMPTY_EDITABLE, m.EMPTY_GPS, true, null, false);
    assert.equal(r.nextItems[0].editableCurrent.model, '');
    assert.equal(r.nextItems[0].gpsCurrent.enabled, false);
    const source = item({ artist: '来源作者', software: '软件' }, gps);
    const imported = m.applySourceMetadataToItem(existing, source, m.DEFAULT_IMPORT_SCOPE_SELECTION, true);
    assert.equal(imported.editableCurrent.artist, '原作者');
    assert.equal(imported.editableCurrent.model, '原相机');
    assert.equal(imported.gpsCurrent.lat, '0');
    const scopes = { camera: true, time: true, copyright: true, gps: true, shooting: true };
    const filled = m.applySourceMetadataToItem(missing, source, scopes, true);
    assert.equal(filled.editableCurrent.artist, '来源作者');
    assert.equal(filled.gpsCurrent.lng, '120');
    assert.equal(m.editableGpsToPoint({ enabled: true, lat: '', lng: '' }), null);
    assert.deepEqual(m.editableGpsToPoint(existing.gpsCurrent), { lat: 0, lng: 0 });
    assert.equal(m.applyCopyrightPresetToItems([existing], { artist: '预设作者', copyright: '版权' }).nextItems[0].editableCurrent.artist, '原作者');
    const complete = item({ model: '相机', dateTimeOriginal: '2026:11:21 10:00:00' }, gps);
    const noGps = item({ model: '相机', dateTimeOriginal: '2026:11:21 10:00:00' });
    const noTime = item({ model: '相机' }, gps);
    assert.deepEqual(m.filterPhotoItems([complete, noGps, noTime], 'auto', true), [noGps, noTime]);
    assert.deepEqual(m.filterPhotoItems([complete, noGps, noTime], 'gps', true), [noGps]);
    assert.deepEqual(m.filterPhotoItems([complete, noGps, noTime], 'time', true), [noTime]);
    assert.deepEqual(m.filterPhotoItems([complete, noGps], 'all', true), [complete, noGps]);
    assert.deepEqual(m.filterPhotoItems([complete, noGps], 'auto', false), [complete, noGps]);
    assert.deepEqual(m.filterPhotoItems([complete], 'camera', true), []);
    const gpsOnly = { gps: true, core: false, time: false, copyright: false, description: false };
    const timeOnly = { ...gpsOnly, gps: false, time: true };
    assert.equal(m.hasSourceMetadata(item(), m.DEFAULT_IMPORT_SCOPE_SELECTION), false);
    assert.equal(m.hasSourceMetadata(item({ artist: '   ' }), m.DEFAULT_IMPORT_SCOPE_SELECTION), false);
    assert.equal(m.hasSourceMetadata(complete, gpsOnly), true);
    assert.equal(m.hasSourceMetadata(noGps, gpsOnly), false);
    assert.equal(m.hasSourceMetadata(noTime, timeOnly), false);
    assert.equal(m.hasSourceMetadata(noGps, timeOnly), true);
    assert.equal(m.hasSourceMetadata(item({ artist: '作者' }), m.DEFAULT_IMPORT_SCOPE_SELECTION), true);
    assert.equal(m.hasSourceMetadata(complete, { ...gpsOnly, gps: false }), false);
    assert.equal(m.hasSourceMetadata(item({}, { enabled: true, lat: '', lng: '120', locationName: '地点' }), gpsOnly), false);
    const pending = { ...complete, editableOriginal: { ...complete.editableOriginal, model: '' } };
    assert.deepEqual(m.filterPhotoItems([complete, pending], 'auto', true), [pending]);
    assert.deepEqual(m.filterPhotoItems([complete, pending], 'gps', true), [pending]);
    assert.deepEqual(m.filterPhotoItems([complete, pending], 'pending', true), [pending]);
    assert.equal(m.isPhotoExifImageName('._良渚文化-玉琮.jpg'), false);
    assert.equal(m.isPhotoExifImageName('目录/._DSC00598-1.JPG'), false);
    assert.equal(m.isPhotoExifImageName('__MACOSX/DSC00598.jpg'), false);
    assert.equal(m.isPhotoExifImageName('良渚文化-玉琮.jpg'), true);
    assert.equal(m.isPhotoExifImageName('DSC00598.JPG'), true);
    const photoFile = { name: 'DSC00598.jpg', size: 10 };
    const directory = { async *values() {
        yield { kind: 'file', name: '._DSC00598.jpg', getFile() { throw new Error('Sidecars must not be read'); } };
        yield { kind: 'file', name: photoFile.name, async getFile() { return photoFile; } };
        yield { kind: 'directory', name: 'folder.jpg' };
    } };
    const directoryEntries = await m.listDirectoryImageEntries(directory);
    assert.equal(directoryEntries.length, 1);
    assert.equal(directoryEntries[0].file, photoFile);
    assert.deepEqual(await m.buildPhotoExifItemsSequentially([{ file: { name: '._DSC00598.jpg' } }], {}), []);

    // Large-batch preview fallback must still decode TIFF files instead of returning raw .tif ObjectURLs.
    assert.equal(m.shouldUseOriginalPreview({ name: 'a.jpg', type: 'image/jpeg' }, true, false), true);
    assert.equal(m.shouldUseOriginalPreview({ name: 'a.jpg', type: 'image/jpeg' }, true, true), false);
    assert.equal(m.shouldUseOriginalPreview({ name: 'scan.tif', type: 'image/tiff' }, true, false), false);
    assert.equal(m.shouldUseOriginalPreview({ name: 'scan.TIFF', type: '' }, true, false), false);

    // Pure directory binding (StrictMode-safe): exact match, size fallback, missing, ambiguous, already linked.
    const h1 = { kind: 'file', name: 'exact.jpg' };
    const h2 = { kind: 'file', name: 'fallback.jpg' };
    const h3 = { kind: 'file', name: 'dup.jpg' };
    const h4 = { kind: 'file', name: 'dup.jpg' };
    const bindingResult = m.bindDirectoryEntriesToItems(
        [
            { id: 'already', file: { name: 'exact.jpg', size: 100, lastModified: 10 }, fileHandle: h1 },
            { id: 'exact', file: { name: 'exact.jpg', size: 100, lastModified: 10 }, fileHandle: null },
            { id: 'fallback', file: { name: 'fallback.jpg', size: 200, lastModified: 10 }, fileHandle: null },
            { id: 'ambig', file: { name: 'dup.jpg', size: 300, lastModified: 10 }, fileHandle: null },
            { id: 'missing', file: { name: 'nope.jpg', size: 400, lastModified: 10 }, fileHandle: null },
        ],
        [
            { fileHandle: h1, file: { name: 'exact.jpg', size: 100, lastModified: 10 } },
            { fileHandle: h2, file: { name: 'fallback.jpg', size: 200, lastModified: 99 } },
            { fileHandle: h3, file: { name: 'dup.jpg', size: 300, lastModified: 10 } },
            { fileHandle: h4, file: { name: 'dup.jpg', size: 300, lastModified: 10 } },
        ],
    );
    assert.equal(bindingResult.matched, 2);
    assert.equal(bindingResult.exactMatched, 1);
    assert.equal(bindingResult.fallbackMatched, 1);
    assert.equal(bindingResult.ambiguous, 1);
    assert.equal(bindingResult.missing, 1);
    assert.equal(bindingResult.boundHandles.get('exact'), h1);
    assert.equal(bindingResult.boundHandles.get('fallback'), h2);
    assert.equal(bindingResult.boundHandles.has('already'), false);

    // Chinese / UTF-8 EXIF fields must round-trip without silent deletion across standard EXIF & XP tags.
    const piexifModule = await import('piexifjs');
    const piexif = piexifModule.default ?? piexifModule;
    const exifReaderModule = await import('exifreader');
    const ExifReader = exifReaderModule.default ?? exifReaderModule;
    const tinyJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
    const chineseExif = m.applyEditableToExif(
        m.createEmptyExifObject(),
        {
            ...m.EMPTY_EDITABLE,
            make: '索尼',
            model: '微单 A7R5',
            lensModel: '索尼 35mm 定焦',
            software: '光影魔术手',
            artist: '笑谈间气吐霓虹',
            copyright: 'Copyright 2026 笑谈间气吐霓虹',
            imageDescription: '西湖日落',
            dateTimeOriginal: '2026:11:21 10:00:00',
        },
        m.EMPTY_GPS,
    );
    const updatedJpeg = piexif.insert(piexif.dump(chineseExif), tinyJpeg);
    const parsedTags = ExifReader.load(Buffer.from(updatedJpeg.split(',')[1], 'base64'));
    assert.equal(parsedTags.Make?.description, '索尼');
    assert.equal(parsedTags.Model?.description, '微单 A7R5');
    assert.equal(parsedTags.LensModel?.description, '索尼 35mm 定焦');
    assert.equal(parsedTags.Software?.description, '光影魔术手');
    assert.equal(parsedTags.Artist?.description, '笑谈间气吐霓虹');
    assert.equal(parsedTags.Copyright?.description, 'Copyright 2026 笑谈间气吐霓虹');
    assert.equal(parsedTags.ImageDescription?.description, '西湖日落');
    assert.equal(parsedTags.XPAuthor?.description, '笑谈间气吐霓虹');
    assert.equal(parsedTags.XPSubject?.description, 'Copyright 2026 笑谈间气吐霓虹');
    assert.equal(parsedTags.XPComment?.description, '西湖日落');
    assert.equal(parsedTags.DateTimeOriginal?.description, '2026:11:21 10:00:00');

    console.log('Photo EXIF batch regression checks passed');
} finally {
    await unlink(path);
}
