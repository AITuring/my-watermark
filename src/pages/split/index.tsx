import React from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { AxisSplitPreview } from '@/pages/split/components/AxisSplitPreview';
import { GeneratedImagesCard } from '@/pages/split/components/GeneratedImagesCard';
import { GridSplitPreview } from '@/pages/split/components/GridSplitPreview';
import { SplitSettingsCard } from '@/pages/split/components/SplitSettingsCard';
import { SplitLoadingStatus } from '@/pages/split/components/SplitLoadingStatus';
import { useImageSplitter } from '@/pages/split/hooks/useImageSplitter';
import { useExportSizeEstimate } from '@/utils/use-export-size-estimate';

const ImageSplitter: React.FC = () => {
  const {
    activeIsAdjusted,
    activePlan,
    activePreviewOrientation,
    activeTitle,
    aspectH,
    aspectW,
    canvasRef,
    commitManualRegionStarts,
    generatedImages,
    gridPlan,
    gridRatioH,
    gridRatioW,
    handleActiveSourceChange,
    handleFileChange,
    handleGridSplit,
    handleHorizontalSplit,
    handleSendToWatermark,
    handleVerticalSplit,
    horizontalPlan,
    hvCount,
    hvCountReduction,
    hvMode,
    hvRatioH,
    hvRatioW,
    isPreviewOpen,
    isProcessing,
    isImporting,
    loadingStatus,
    middleOverlapPercent,
    overlapPercent,
    quality,
    previewIndex,
    previewUrl,
    resetManualRegionStart,
    setAspectH,
    setAspectW,
    setGridRatioH,
    setGridRatioW,
    setHvCount,
    setHvCountReduction,
    setHvMode,
    setHvRatioH,
    setHvRatioW,
    setIsPreviewOpen,
    setMiddleOverlapPercent,
    setOverlapPercent,
    setQuality,
    setPreviewIndex,
    sourceImageSummaries,
    sourceFileName,
    sourceItemsCount,
    sourceImage,
    sourceNaturalWidth,
    sourceNaturalHeight,
    activeSourceId,
    verticalPlan,
  } = useImageSplitter();
  const [splitMethod, setSplitMethod] = React.useState<'axis' | 'grid'>('axis');
  const hasPreview = Boolean(previewUrl && sourceImage && (splitMethod === 'grid' ? gridPlan : activePlan));
  const sampleRegion = splitMethod === 'grid' ? gridPlan?.regions[0] : activePlan?.regions[0];
  const outputWidth = splitMethod === 'grid'
    ? gridPlan?.regions[0]?.width ?? 0
    : activePreviewOrientation === 'vertical' ? activePlan?.regions[0]?.size ?? 0 : activePlan?.fixedOtherSize ?? 0;
  const outputHeight = splitMethod === 'grid'
    ? gridPlan?.regions[0]?.height ?? 0
    : activePreviewOrientation === 'horizontal' ? activePlan?.regions[0]?.size ?? 0 : activePlan?.fixedOtherSize ?? 0;
  const estimatedBytes = useExportSizeEstimate(previewUrl, sourceNaturalWidth ?? 0, sourceNaturalHeight ?? 0,
    sampleRegion ? splitMethod === 'grid'
      ? { x: 'startX' in sampleRegion ? sampleRegion.startX : 0,
          y: 'startY' in sampleRegion ? sampleRegion.startY : 0, width: outputWidth, height: outputHeight }
      : { x: activePreviewOrientation === 'vertical' && 'start' in sampleRegion ? sampleRegion.start : 0,
          y: activePreviewOrientation === 'horizontal' && 'start' in sampleRegion ? sampleRegion.start : 0,
          width: outputWidth, height: outputHeight }
      : null, outputWidth, outputHeight, quality);

  return (
    <div className="mx-auto max-w-[1760px] px-3 py-3 lg:px-4">
      <div className="mb-3">
        <h2 className="text-2xl font-bold text-foreground">长图智能切片</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">支持多图上传，统一参数批量切图，并可批量下载或导出 ZIP。</p>
      </div>

      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {loadingStatus && <div className="mb-4"><SplitLoadingStatus status={loadingStatus} /></div>}

      <div className={hasPreview ? 'grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)] 2xl:grid-cols-[380px_minmax(0,1fr)]' : ''}>
        <div className={hasPreview ? 'xl:sticky xl:top-4 xl:self-start' : ''}>
          <SplitSettingsCard
            hasSourceImage={Boolean(sourceImage)}
            isProcessing={isProcessing || isImporting}
            isImporting={isImporting}
            splitMethod={splitMethod}
            sourceItems={sourceImageSummaries}
            sourceItemsCount={sourceItemsCount}
            activeSourceId={activeSourceId}
            hvMode={hvMode}
            hvRatioW={hvRatioW}
            hvRatioH={hvRatioH}
            hvCount={hvCount}
            hvCountReduction={hvCountReduction}
            middleOverlapPercent={middleOverlapPercent}
            overlapPercent={overlapPercent}
            gridRatioW={gridRatioW}
            gridRatioH={gridRatioH}
            aspectW={aspectW}
            aspectH={aspectH}
            activePreviewOrientation={activePreviewOrientation}
            sourceNaturalWidth={sourceNaturalWidth}
            sourceNaturalHeight={sourceNaturalHeight}
            sourceFileName={sourceFileName}
            quality={quality}
            onQualityChange={setQuality}
            outputWidth={outputWidth}
            outputHeight={outputHeight}
            estimatedBytes={estimatedBytes}
            verticalPlan={verticalPlan}
            horizontalPlan={horizontalPlan}
            onFileChange={handleFileChange}
            onActiveSourceChange={handleActiveSourceChange}
            onSplitMethodChange={setSplitMethod}
            onHvModeChange={setHvMode}
            onHvRatioWChange={setHvRatioW}
            onHvRatioHChange={setHvRatioH}
            onHvCountChange={setHvCount}
            onHvCountReductionChange={setHvCountReduction}
            onMiddleOverlapPercentChange={setMiddleOverlapPercent}
            onOverlapPercentChange={setOverlapPercent}
            onGridRatioWChange={setGridRatioW}
            onGridRatioHChange={setGridRatioH}
            onAspectWChange={setAspectW}
            onAspectHChange={setAspectH}
            onVerticalSplit={handleVerticalSplit}
            onHorizontalSplit={handleHorizontalSplit}
            onGridSplit={handleGridSplit}
          />
        </div>

        {hasPreview && (
          <Card className="overflow-hidden border-border/70 bg-card/92 dark:bg-card/78">
            <CardContent className="space-y-2 p-3">
              {splitMethod === 'axis' ? (
                <AxisSplitPreview
                  title={activeTitle}
                  imageUrl={previewUrl!}
                  naturalWidth={sourceNaturalWidth!}
                  naturalHeight={sourceNaturalHeight!}
                  plan={activePlan!}
                  isAdjusted={activeIsAdjusted}
                  onCommitStarts={(starts) => commitManualRegionStarts(activePreviewOrientation, starts)}
                  onReset={() => resetManualRegionStart(activePreviewOrientation)}
                />
              ) : (
                <GridSplitPreview
                  title="规则网格预览"
                  imageUrl={previewUrl!}
                  naturalWidth={sourceNaturalWidth!}
                  naturalHeight={sourceNaturalHeight!}
                  plan={gridPlan!}
                />
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <GeneratedImagesCard
        images={generatedImages}
        isPreviewOpen={isPreviewOpen}
        previewIndex={previewIndex}
        onOpenChange={setIsPreviewOpen}
        onPreviewIndexChange={setPreviewIndex}
        onSendToWatermark={handleSendToWatermark}
      />
    </div>
  );
};

export default ImageSplitter;
