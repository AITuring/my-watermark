import { Fragment, memo } from 'react';
import { Line } from 'react-konva';

const OFFSETS = [0.25, 0.5, 0.75];
const GUIDE_STYLE = { stroke: 'red', strokeWidth: 1, dash: [4, 6], listening: false };

export default memo(function WatermarkGuideLines({ width, height }: { width: number; height: number }) {
    if (width <= 0 || height <= 0) return null;

    return OFFSETS.map(offset => (
        <Fragment key={offset}>
            <Line points={[0, height * offset, width, height * offset]} {...GUIDE_STYLE} />
            <Line points={[width * offset, 0, width * offset, height]} {...GUIDE_STYLE} />
        </Fragment>
    ));
});
