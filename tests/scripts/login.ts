import qrcodeTerminal from 'qrcode-terminal';

import { CookieManager } from '../../src/cookie.js';
import { checkQrCodeStatus, QrCodeStatus, requestQrCodeInfo } from '../../src/login.js';
import { createRiskCookieGot } from '../../src/risk.js';
import { AUTH_COOKIE_PATH, saveCookieManagerToFile } from '../helpers/auth.js';

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

async function main(): Promise<void> {
    const client = await createRiskCookieGot(new CookieManager());
    const qrCodeResult = await requestQrCodeInfo(client);

    if (qrCodeResult.isErr()) {
        throw qrCodeResult.error;
    }

    const { qrCodeKey, url } = qrCodeResult.value;
    console.log('Scan the QR code below with the Bilibili app:');
    qrcodeTerminal.generate(url, { small: true });
    console.log(`If the QR code is unreadable, open: ${url}`);

    let lastStatus: QrCodeStatus | null = null;

    while (true) {
        const statusResult = await checkQrCodeStatus(client, qrCodeKey);
        if (statusResult.isErr()) {
            throw statusResult.error;
        }

        const status = statusResult.value;
        if (status !== lastStatus) {
            switch (status) {
                case QrCodeStatus.waiting:
                    console.log('Waiting for QR code scan...');
                    break;
                case QrCodeStatus.scanned:
                    console.log('QR code scanned, waiting for confirmation...');
                    break;
                case QrCodeStatus.success:
                    await saveCookieManagerToFile(client.getCookieManager(), AUTH_COOKIE_PATH);
                    console.log(`Login successful. Cookie jar saved to ${AUTH_COOKIE_PATH}.`);
                    return;
                case QrCodeStatus.expired:
                    throw new Error('QR code expired before login completed.');
            }
            lastStatus = status;
        }

        await sleep(1000);
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
