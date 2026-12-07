import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FolderOpen,
  Trash2,
  Plus,
  Save,
  FileText,
  RefreshCw,
  X,
  ArrowRight,
  Wand2,
  Search
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import DarkToggle from '@/components/DarkToggle';

// Types for File System Access API
interface FileSystemHandle {
  kind: 'file' | 'directory';
  name: string;
}

interface FileSystemFileHandle extends FileSystemHandle {
  kind: 'file';
  getFile(): Promise<File>;
  move(newName: string): Promise<void>;
}

interface FileSystemDirectoryHandle extends FileSystemHandle {
  kind: 'directory';
  values(): AsyncIterableIterator<FileSystemHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle>;
  removeEntry(name: string): Promise<void>;
}

interface FileItem {
  id: string;
  originalName: string;
  newName: string;
  handle: FileSystemFileHandle;
  status: 'pending' | 'success' | 'error';
  error?: string;
}

type Rule =
  | { id: string; type: 'replace'; value: string; replacement: string }
  | { id: string; type: 'insert_before'; value: string; insertedText: string }
  | { id: string; type: 'delete' | 'add_prefix' | 'add_suffix'; value: string };

const RULE_LABELS: Record<Rule['type'], string> = {
  replace: '替换',
  insert_before: '插入',
  delete: '删除',
  add_prefix: '前缀',
  add_suffix: '后缀'
};

const RULE_CONFIGS: Array<{
  type: Rule['type'];
  label: string;
  placeholder: string;
  id: string;
}> = [
  { type: 'insert_before', label: '在指定文字前插入', placeholder: '输入定位标记...', id: 'insert-before-input' },
  { type: 'replace', label: '查找并替换', placeholder: '输入要查找的原文本...', id: 'replace-input' },
  { type: 'delete', label: '删除文本', placeholder: '输入要删除的文本，点击 + 添加...', id: 'delete-input' },
  { type: 'add_prefix', label: '添加前缀', placeholder: '输入前缀，点击 + 添加...', id: 'prefix-input' },
  { type: 'add_suffix', label: '添加后缀', placeholder: '输入后缀，点击 + 添加...', id: 'suffix-input' }
];

const getFileNameDiff = (originalName: string, newName: string) => {
  const original = Array.from(originalName);
  const next = Array.from(newName);
  const sharedLength = Math.min(original.length, next.length);
  let prefixLength = 0;
  let suffixLength = 0;

  while (prefixLength < sharedLength && original[prefixLength] === next[prefixLength]) {
    prefixLength += 1;
  }
  while (
    suffixLength < original.length - prefixLength &&
    suffixLength < next.length - prefixLength &&
    original[original.length - suffixLength - 1] === next[next.length - suffixLength - 1]
  ) {
    suffixLength += 1;
  }

  return {
    removed: original.slice(prefixLength, original.length - suffixLength).join(''),
    added: next.slice(prefixLength, next.length - suffixLength).join('')
  };
};

const FilePreviewRow = ({ file }: { file: FileItem }) => {
  const nameDiff = getFileNameDiff(file.originalName, file.newName);
  const hasNameChange = nameDiff.removed.length > 0 || nameDiff.added.length > 0;

  return (
    <motion.div
      layout
      className={`group flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors
        ${file.status === 'success' ? 'bg-green-50 dark:bg-green-900/20 border-green-100 dark:border-green-900/30' :
          file.status === 'error' ? 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-900/30' :
          'bg-background/88 dark:bg-card/72 border-border/70 hover:border-purple-200 dark:hover:border-purple-700/50'}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
          <FileText className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="grid min-w-0 grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-start">
            <div className="min-w-0">
              <span className="mr-2 text-[10px] font-medium text-muted-foreground">原名</span>
              <span className="break-all text-sm leading-relaxed text-muted-foreground">{file.originalName}</span>
            </div>
            <ArrowRight className="hidden h-3 w-3 shrink-0 text-muted-foreground/60 md:mt-1 md:block" />
            <div className="min-w-0">
              <span className="mr-2 text-[10px] font-medium text-muted-foreground">新名</span>
              <span className={`break-all text-sm font-medium leading-relaxed ${
                file.originalName !== file.newName
                  ? 'text-[#8C7CF0] dark:text-[#A79AF5]'
                  : 'text-foreground'
              }`}>{file.newName}</span>
            </div>
          </div>

          {hasNameChange && (
            <div
              className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-relaxed"
              aria-label={`改动：${nameDiff.removed ? `删除 ${nameDiff.removed}` : ''}${nameDiff.removed && nameDiff.added ? '；' : ''}${nameDiff.added ? `新增 ${nameDiff.added}` : ''}`}
            >
              <span className="shrink-0 font-medium text-muted-foreground">改动：</span>
              {nameDiff.removed && (
                <span className="break-all text-red-600 dark:text-red-400">
                  <span className="mr-1 text-[10px] font-semibold">−</span>{nameDiff.removed}
                </span>
              )}
              {nameDiff.added && (
                <span className="break-all text-emerald-700 dark:text-emerald-400">
                  <span className="mr-1 text-[10px] font-semibold">＋</span>{nameDiff.added}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {file.status === 'success' && (
        <span className="shrink-0 px-2 text-xs font-medium text-green-600">完成</span>
      )}
      {file.status === 'error' && (
        <span className="shrink-0 px-2 text-xs font-medium text-red-600">错误</span>
      )}
    </motion.div>
  );
};

type PermissionDescriptorOptions = { mode?: 'read' | 'readwrite' };
type PermissionCapableHandle = FileSystemHandle & {
  queryPermission?: (options: PermissionDescriptorOptions) => Promise<PermissionState>;
  requestPermission?: (options: PermissionDescriptorOptions) => Promise<PermissionState>;
};
type DirectoryHandleWithValues = FileSystemDirectoryHandle & {
  values: () => AsyncIterable<FileSystemHandle>;
};
type WindowWithFsPicker = Window & {
  showDirectoryPicker?: (options?: PermissionDescriptorOptions) => Promise<DirectoryHandleWithValues>;
  showOpenFilePicker?: (options?: { multiple?: boolean }) => Promise<FileSystemFileHandle[]>;
};

const FileRenamer: React.FC = () => {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [ruleInputs, setRuleInputs] = useState<Record<Rule['type'], string>>({
    replace: '',
    insert_before: '',
    delete: '',
    add_prefix: '',
    add_suffix: ''
  });
  const [replacementInput, setReplacementInput] = useState('');
  const [insertBeforeInput, setInsertBeforeInput] = useState('');
  const [filterKeyword, setFilterKeyword] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // --- File System Access ---
  const handleSelectDirectory = async () => {
    try {
      const picker = (window as WindowWithFsPicker).showDirectoryPicker;
      if (!picker) {
        toast.error('当前浏览器不支持文件夹访问接口');
        return;
      }
      const handle = await picker();
      setDirHandle(handle);

      const fileList: FileItem[] = [];
      for await (const entry of handle.values()) {
        if (entry.kind === 'file') {
          if (!entry.name.startsWith('.')) {
            fileList.push({
              id: Math.random().toString(36).slice(2, 11),
              originalName: entry.name,
              newName: entry.name,
              handle: entry as FileSystemFileHandle,
              status: 'pending'
            });
          }
        }
      }
      setFiles(fileList.sort((a, b) => a.originalName.localeCompare(b.originalName)));
      toast.success(`已加载 ${fileList.length} 个文件`);
    } catch (err) {
      console.error(err);
      if ((err as Error).name !== 'AbortError') {
        toast.error('无法访问目录，请重试。');
      }
    }
  };

  const handleSelectFiles = async () => {
    try {
      const picker = (window as WindowWithFsPicker).showOpenFilePicker;
      if (!picker) {
        toast.error('当前浏览器不支持文件选择接口');
        return;
      }
      const handles = await picker({ multiple: true });

      const fileList: FileItem[] = [];
      for (const handle of handles) {
        fileList.push({
          id: Math.random().toString(36).slice(2, 11),
          originalName: handle.name,
          newName: handle.name,
          handle,
          status: 'pending'
        });
      }

      setFiles(prev => {
        const newFiles = [...prev, ...fileList];
        return newFiles.sort((a, b) => a.originalName.localeCompare(b.originalName));
      });

      toast.success(`已添加 ${fileList.length} 个文件`);
    } catch (err) {
      console.error(err);
      if ((err as Error).name !== 'AbortError') {
        toast.error('无法选择文件，请重试。');
      }
    }
  };

  const clearFiles = () => {
    setFiles([]);
    setDirHandle(null);
    setRules([]);
    setFilterKeyword('');
    toast.success('已清空列表');
  };

  const verifyPermission = async (handle: PermissionCapableHandle, readWrite: boolean) => {
    const options: PermissionDescriptorOptions = readWrite ? { mode: 'readwrite' } : {};
    try {
      if ((await handle.queryPermission?.(options)) === 'granted') {
        return true;
      }
      if ((await handle.requestPermission?.(options)) === 'granted') {
        return true;
      }
    } catch (error) {
      console.error("Permission request failed", error);
    }
    return false;
  };

  // --- Rules Logic ---
  const addRule = (type: Rule['type'], rawValue: string, rawSecondary = '') => {
    const value = rawValue.replace(/[\r\n]+/g, '');
    if (!value.trim()) return false;
    const id = Math.random().toString(36).slice(2, 11);
    if (type === 'replace') {
      const replacement = rawSecondary.replace(/[\r\n]+/g, '');
      if (!replacement.trim()) return false;
      setRules(prev => [...prev, { id, type, value, replacement }]);
    } else if (type === 'insert_before') {
      const insertedText = rawSecondary.replace(/[\r\n]+/g, '');
      if (!insertedText.trim()) return false;
      setRules(prev => [...prev, { id, type, value, insertedText }]);
    } else {
      setRules(prev => [...prev, { id, type, value }]);
    }
    return true;
  };

  const updateRuleInput = (type: Rule['type'], value: string) => {
    setRuleInputs(prev => ({ ...prev, [type]: value.replace(/[\r\n]+/g, '') }));
  };

  const submitRule = (type: Rule['type']) => {
    const value = ruleInputs[type];
    if (type === 'replace' && !replacementInput.trim()) {
      toast.error('请填写“替换为”；只删除文本可使用“删除文本”规则');
      return;
    }
    if (type === 'insert_before' && !insertBeforeInput.trim()) {
      toast.error('请填写要插入的内容');
      return;
    }
    if (!addRule(type, value, type === 'insert_before' ? insertBeforeInput : replacementInput)) return;
    setRuleInputs(prev => ({ ...prev, [type]: '' }));
    if (type === 'replace') setReplacementInput('');
    if (type === 'insert_before') setInsertBeforeInput('');
  };

  const removeRule = (id: string) => {
    setRules(prev => prev.filter(r => r.id !== id));
  };

  // --- Preview Calculation ---
  const processedFiles = useMemo(() => {
    return files
      .filter(file => file.originalName.toLowerCase().includes(filterKeyword.toLowerCase()))
      .map(file => {
      const name = file.originalName;
      const extIndex = name.lastIndexOf('.');
      let baseName = extIndex !== -1 ? name.substring(0, extIndex) : name;
      const extension = extIndex !== -1 ? name.substring(extIndex) : '';

      rules.forEach(rule => {
        if (rule.type === 'replace') {
          baseName = baseName.split(rule.value).join(rule.replacement);
        } else if (rule.type === 'insert_before') {
          const markerIndex = baseName.indexOf(rule.value);
          const alreadyInserted = markerIndex >= 0 && baseName.slice(0, markerIndex).endsWith(rule.insertedText);
          if (markerIndex >= 0 && !alreadyInserted) {
            baseName = `${baseName.slice(0, markerIndex)}${rule.insertedText}${baseName.slice(markerIndex)}`;
          }
        } else if (rule.type === 'delete') {
          baseName = baseName.split(rule.value).join('');
        } else if (rule.type === 'add_prefix') {
          baseName = rule.value + baseName;
        } else if (rule.type === 'add_suffix') {
          baseName = baseName + rule.value;
        }
      });

      return {
        ...file,
        newName: baseName + extension
      };
    });
  }, [files, rules, filterKeyword]);

  // --- Execution ---
  type RenameWritableStream = {
    write: (data: Blob | ArrayBuffer) => Promise<void>;
    close: () => Promise<void>;
    abort?: () => Promise<void>;
  };
  type RenameFileHandle = FileSystemFileHandle & {
    createWritable?: () => Promise<RenameWritableStream>;
    isSameEntry?: (other: FileSystemFileHandle) => Promise<boolean>;
    move?: (newName: string) => Promise<void>;
  };

  const hasControlChar = (value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      const code = value.charCodeAt(i);
      if (code <= 31 || code === 127) return true;
    }
    return false;
  };

  const validateTargetFileName = (name: string): string | null => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === '.' || trimmed === '..') {
      return '目标文件名不能为空或保留名';
    }
    if (/[/\\:*?"<>|]/.test(name) || hasControlChar(name)) {
      return '目标文件名包含非法字符或换行符';
    }
    return null;
  };

  const writeBytesToDirectoryFile = async (
    dir: FileSystemDirectoryHandle,
    fileName: string,
    data: Blob | ArrayBuffer,
    createNew: boolean
  ): Promise<FileSystemFileHandle> => {
    const targetHandle = (await dir.getFileHandle(fileName, { create: true })) as RenameFileHandle;
    if (typeof targetHandle.createWritable !== 'function') {
      throw new Error('当前浏览器不支持文件写入接口');
    }
    const writable = await targetHandle.createWritable();
    try {
      await writable.write(data);
      await writable.close();
      return targetHandle;
    } catch (error) {
      await writable.abort?.().catch(() => {});
      if (createNew) {
        await dir.removeEntry(fileName).catch(() => {});
      }
      throw error;
    }
  };

  const renameInDirectorySafely = async (
    dir: FileSystemDirectoryHandle,
    sourceHandle: FileSystemFileHandle,
    originalName: string,
    newName: string
  ): Promise<FileSystemFileHandle> => {
    let existingTarget: FileSystemFileHandle | null = null;
    try {
      existingTarget = await dir.getFileHandle(newName);
    } catch (error: unknown) {
      if (!(error instanceof Error) || error.name !== 'NotFoundError') {
        throw error;
      }
    }

    const isCaseOnlySameEntry = existingTarget
      ? Boolean(await (existingTarget as RenameFileHandle).isSameEntry?.(sourceHandle))
      : false;

    if (existingTarget && !isCaseOnlySameEntry) {
      throw new Error(`目标文件名 "${newName}" 已存在，已跳过以防覆盖`);
    }

    const movableSource = sourceHandle as RenameFileHandle;
    if (typeof movableSource.move === 'function') {
      await movableSource.move(newName);
      return await dir.getFileHandle(newName);
    }

    const fileData = await sourceHandle.getFile();
    const bytes = await fileData.arrayBuffer();

    if (isCaseOnlySameEntry) {
      // Case-insensitive filesystems (macOS/Windows) map both names to the same
      // inode; route through a unique temp file so removeEntry never deletes data.
      const tempName = `.rename-tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await writeBytesToDirectoryFile(dir, tempName, bytes, true);
      await dir.removeEntry(originalName);
      const nextHandle = await writeBytesToDirectoryFile(dir, newName, bytes, true);
      await dir.removeEntry(tempName).catch(() => {});
      return nextHandle;
    }

    const nextHandle = await writeBytesToDirectoryFile(dir, newName, bytes, true);
    await dir.removeEntry(originalName);
    return nextHandle;
  };

  const handleRename = async () => {
    if (processedFiles.length === 0) return;

    // 预检：禁止非法文件名与批次内目标重名冲突（忽略大小写）
    const seenTargets = new Map<string, string>();
    for (const file of processedFiles) {
      if (file.originalName === file.newName) continue;
      const invalidReason = validateTargetFileName(file.newName);
      if (invalidReason) {
        toast.error(`"${file.originalName}" -> "${file.newName}"：${invalidReason}`);
        return;
      }
      const key = file.newName.toLowerCase();
      if (seenTargets.has(key)) {
        toast.error(`目标文件名冲突："${file.newName}" 与 "${seenTargets.get(key)}" 重名，请调整规则后再执行`);
        return;
      }
      seenTargets.set(key, file.originalName);
    }

    // 尝试获取工作目录句柄，以优化批量处理权限
    let workingDirHandle = dirHandle;

    if (!workingDirHandle && processedFiles.length > 1) {
        const confirmMsg = "检测到您选择了多个文件。\n\n为了避免浏览器对每个文件都弹出权限请求，建议您授权这些文件所在的文件夹。\n\n是否现在选择文件夹？";
        if (window.confirm(confirmMsg)) {
            try {
                const picker = (window as WindowWithFsPicker).showDirectoryPicker;
                if (picker) {
                    workingDirHandle = await picker({ mode: 'readwrite' });
                }
            } catch {
                console.log("User cancelled directory selection");
            }
        }
    }

    // 1. 权限检查
    if (workingDirHandle) {
        const hasPerm = await verifyPermission(workingDirHandle, true);
        if (!hasPerm) {
            toast.error("请授予文件夹读写权限以进行重命名操作");
            return;
        }
    } else {
        // 如果是单文件模式，尝试获取第一个文件的权限
        if (processedFiles.length > 0) {
             const hasPerm = await verifyPermission(processedFiles[0].handle, true);
             if (!hasPerm) {
                 toast.error("请授予文件读写权限");
                 return;
             }
        }
    }

    setIsProcessing(true);

    const newFiles = processedFiles.map(file => ({ ...file }));
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < newFiles.length; i++) {
      const file = newFiles[i];
      if (file.originalName === file.newName) continue;

      try {
        let renamed = false;
        let nextHandle = file.handle;

        // 策略 A: 如果有目录句柄，优先通过目录操作（只需要目录权限）
        if (workingDirHandle) {
            const dirFileHandle = (await workingDirHandle.getFileHandle(file.originalName)) as RenameFileHandle;
            const isSame = await dirFileHandle.isSameEntry?.(file.handle);

            if (isSame) {
                nextHandle = await renameInDirectorySafely(
                  workingDirHandle,
                  dirFileHandle,
                  file.originalName,
                  file.newName
                );
                renamed = true;
            }
        }

        // 策略 B: 直接操作文件句柄（可能需要单独权限）
        if (!renamed) {
            const movable = file.handle as RenameFileHandle;
            if (typeof movable.move === 'function') {
               await movable.move(file.newName);
               renamed = true;
            }
        }

        if (!renamed) {
            throw new Error("无法重命名：浏览器不支持直接操作且未提供有效目录权限");
        }

        newFiles[i].handle = nextHandle;
        newFiles[i].status = 'success';
        newFiles[i].error = undefined;
        newFiles[i].originalName = file.newName; // Update for next run
        successCount++;
      } catch (err) {
        console.error(`Failed to rename ${file.originalName}`, err);
        newFiles[i].status = 'error';
        newFiles[i].error = (err as Error).message;
        failCount++;
      }
    }

    setFiles(prev => {
      const processedMap = new Map(newFiles.map(f => [f.id, f]));
      return prev.map(f => processedMap.get(f.id) || f);
    });
    setIsProcessing(false);

    if (successCount > 0) {
        toast.success(`成功重命名 ${successCount} 个文件`);
    }
    if (failCount > 0) {
        toast.error(`${failCount} 个文件重命名失败，请查看列表状态`);
    }
  };

  // --- UI Components ---
  return (
    <div className="min-h-screen bg-background p-6 font-sans text-foreground transition-colors duration-300">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-[#8C7CF0] to-[#C6B9FF]">
              文件批量改名
            </h1>
            <p className="mt-2 flex items-center gap-2 text-muted-foreground">
              <Wand2 className="w-4 h-4 text-[#C6B9FF]" />
              简洁 · 优雅 · 智能文件管理
            </p>
          </div>
          <div className="flex gap-3 items-center">
            <DarkToggle />
             {files.length > 0 && (
                <Button
                    variant="outline"
                    onClick={clearFiles}
                    className="h-8 text-sm text-muted-foreground hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20"
                >
                    <Trash2 className="w-4 h-4 mr-2" />
                    清空
                </Button>
             )}
            <Button
                onClick={handleSelectFiles}
                className="h-8 rounded-full border border-[#8C7CF0]/40 bg-background/90 px-5 text-sm text-[#8C7CF0] shadow-sm transition-all hover:bg-purple-50 dark:bg-card/80 dark:hover:bg-purple-900/20"
            >
                <FileText className="w-4 h-4 mr-2" />
                选择文件
            </Button>
            <Button
                onClick={handleSelectDirectory}
                className="h-8 text-sm bg-gradient-to-r from-[#8C7CF0] to-[#C6B9FF] hover:opacity-90 transition-opacity shadow-sm text-white border-0 rounded-full px-5"
            >
                <FolderOpen className="w-4 h-4 mr-2" />
                选择文件夹
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          {/* Left Panel: Rules */}
          <div className="lg:col-span-4 space-y-6">
            <Card className="rounded-2xl border-0 bg-card/90 p-6 shadow-sm ring-1 ring-border/60 backdrop-blur-sm dark:bg-card/80">
              <h2 className="mb-4 flex items-center text-lg font-semibold text-foreground">
                <RefreshCw className="w-5 h-5 mr-2 text-[#8C7CF0]" />
                改名规则
              </h2>

              <div className="space-y-4">
                {/* Add Rule Controls */}
                <div className="space-y-3">
                  {RULE_CONFIGS.map(({ type, label, placeholder, id }) => (
                    <div
                      key={type}
                      className="rounded-xl border border-border/70 bg-muted/55 p-3"
                    >
                      <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor={id}>
                        {label}
                      </label>
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1 space-y-2">
                          {(type === 'replace' || type === 'insert_before') && (
                            <label className="block text-[11px] font-medium text-muted-foreground" htmlFor={id}>
                              {type === 'replace' ? '查找内容' : '定位标记'}
                            </label>
                          )}
                          <Textarea
                            id={id}
                            rows={type === 'replace' ? 2 : 3}
                            value={ruleInputs[type]}
                            placeholder={type === 'replace'
                              ? '例如 辽-鎏金錾花银骨朵-'
                              : type === 'insert_before' ? '例如 DSC' : placeholder}
                            className="min-h-[72px] w-full resize-y rounded-lg border-border/80 bg-background/95 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-[#C6B9FF]/45"
                            onChange={(e) => updateRuleInput(type, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                e.preventDefault();
                                submitRule(type);
                              }
                            }}
                          />
                          {type === 'replace' && (
                            <div className="space-y-1.5">
                              <label className="block text-[11px] font-medium text-muted-foreground" htmlFor="replace-with-input">
                                替换为
                              </label>
                              <Textarea
                                id="replace-with-input"
                                rows={2}
                                value={replacementInput}
                                placeholder="例如 辽-鎏金錾花银骨朵-国家博物馆藏-"
                                className="min-h-[72px] w-full resize-y rounded-lg border-border/80 bg-background/95 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-[#C6B9FF]/45"
                                onChange={(e) => setReplacementInput(e.target.value.replace(/[\r\n]+/g, ''))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                    e.preventDefault();
                                    submitRule(type);
                                  }
                                }}
                              />
                            </div>
                          )}
                          {type === 'insert_before' && (
                            <div className="space-y-1.5">
                              <label className="block text-[11px] font-medium text-muted-foreground" htmlFor="insert-before-content-input">
                                插入内容
                              </label>
                              <Textarea
                                id="insert-before-content-input"
                                rows={2}
                                value={insertBeforeInput}
                                placeholder="例如 国家博物馆藏-"
                                className="min-h-[72px] w-full resize-y rounded-lg border-border/80 bg-background/95 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-[#C6B9FF]/45"
                                onChange={(e) => setInsertBeforeInput(e.target.value.replace(/[\r\n]+/g, ''))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                    e.preventDefault();
                                    submitRule(type);
                                  }
                                }}
                              />
                            </div>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="mt-1 text-[#8C7CF0] hover:bg-purple-50 dark:hover:bg-purple-900/20"
                          onClick={() => submitRule(type)}
                        >
                          <Plus className="w-4 h-4" />
                        </Button>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        {type === 'replace'
                          ? '替换文件名主体中的所有匹配项，扩展名保持不变。'
                          : type === 'insert_before'
                            ? '在第一个定位标记前插入；没有标记的文件保持不变。'
                            : '支持长文本输入，使用 `Cmd/Ctrl + Enter` 或点击 + 添加'}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Active Rules List */}
                <div className="space-y-2 mt-4">
                  <AnimatePresence>
                    {rules.map(rule => (
                      <motion.div
                        key={rule.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="group flex items-center justify-between rounded-xl border border-purple-200/55 bg-background/90 p-3 shadow-sm dark:border-purple-900/40 dark:bg-card/85"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Badge variant="secondary" className="bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-300 border-0">
                            {RULE_LABELS[rule.type]}
                          </Badge>
                          <span className="min-w-0 break-all text-sm font-medium text-foreground">
                            {rule.type === 'replace' ? (
                              <>
                                &quot;{rule.value}&quot;
                                <ArrowRight className="mx-1 inline h-3 w-3 text-muted-foreground" />
                                &quot;{rule.replacement}&quot;
                              </>
                            ) : rule.type === 'insert_before' ? (
                              <>
                                在 &quot;{rule.value}&quot; 前插入 &quot;{rule.insertedText}&quot;
                              </>
                            ) : (
                              <>&quot;{rule.value}&quot;</>
                            )}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`删除${RULE_LABELS[rule.type]}规则`}
                          onClick={() => removeRule(rule.id)}
                          className="text-muted-foreground/60 transition-colors hover:text-red-400"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {rules.length === 0 && (
                    <div className="py-8 text-center text-sm text-muted-foreground">
                      暂无规则，请输入上方内容并点击 + 号添加
                    </div>
                  )}
                </div>
              </div>
            </Card>

            <Button
              className="w-full h-12 text-lg bg-gradient-to-r from-[#8C7CF0] to-[#C6B9FF] hover:shadow-lg hover:shadow-purple-200 transition-all rounded-xl"
              disabled={files.length === 0 || rules.length === 0 || isProcessing}
              onClick={handleRename}
            >
              {isProcessing ? '处理中...' : '应用更改'}
              {!isProcessing && <Save className="w-5 h-5 ml-2" />}
            </Button>
          </div>

          {/* Right Panel: File List */}
          <div className="lg:col-span-8">
            <Card className="flex h-[600px] flex-col overflow-hidden rounded-2xl border-0 bg-card/90 shadow-sm ring-1 ring-border/60 backdrop-blur-sm dark:bg-card/80">
              <div className="flex items-center justify-between border-b border-border/60 bg-background/45 p-4 dark:bg-card/55">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-muted-foreground" />
                  <span className="font-semibold text-foreground">文件预览</span>
                  <Badge variant="outline" className="ml-2 border-border/70 text-muted-foreground">
                    {processedFiles.length !== files.length ? `${processedFiles.length} / ${files.length}` : files.length} 个文件
                  </Badge>
                </div>
                {files.length > 0 && (
                   <div className="relative">
                     <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
                     <Input
                       type="text"
                       value={filterKeyword}
                       onChange={(e) => setFilterKeyword(e.target.value)}
                       placeholder="筛选文件名..."
                       className="h-7 w-40 rounded-lg border-border/70 bg-background/95 py-1 pl-8 pr-3 text-xs placeholder:text-muted-foreground focus-visible:ring-[#8C7CF0]/40"
                     />
                   </div>
                )}
              </div>

              <ScrollArea className="flex-1 p-4">
                <div className="space-y-2">
                  {processedFiles.length === 0 ? (
                    <div className="flex min-h-[400px] h-full flex-col items-center justify-center text-muted-foreground">
                      <div className="mb-4 flex h-32 w-32 items-center justify-center rounded-full bg-muted/60">
                        <FolderOpen className="h-12 w-12 text-muted-foreground/65" />
                      </div>
                      <p className="text-lg font-medium">尚未选择文件</p>
                      <p className="text-sm mt-2">请选择文件夹或文件开始重命名</p>
                    </div>
                  ) : (
                    processedFiles.map(file => <FilePreviewRow key={file.id} file={file} />)
                  )}
                </div>
              </ScrollArea>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FileRenamer;
