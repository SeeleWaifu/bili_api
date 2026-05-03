import { copyFile, mkdir } from 'node:fs/promises';

const assetGroups = [
    {
        sourceDir: new URL('../src/geetest/simulator/ui/', import.meta.url),
        targetDir: new URL('../build/geetest/simulator/ui/', import.meta.url),
        assets: ['ui.html', 'client.js', 'style_https.1.5.8.css', 'sprite2x.1.5.4.png'],
    },
    {
        sourceDir: new URL('../src/geetest/simulator/onnx/', import.meta.url),
        targetDir: new URL('../build/geetest/simulator/onnx/', import.meta.url),
        assets: ['yolov8s.onnx', 'siamese.onnx'],
    },
];

await Promise.all(
    assetGroups.map(async ({ sourceDir, targetDir, assets }) => {
        await mkdir(targetDir, { recursive: true });
        await Promise.all(
            assets.map((asset) => copyFile(new URL(asset, sourceDir), new URL(asset, targetDir))),
        );
    }),
);
