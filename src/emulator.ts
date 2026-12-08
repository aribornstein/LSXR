import { DevUI } from '@iwer/devui';
import { SyntheticEnvironmentModule } from '@iwer/sem';
import { XRDevice, metaQuest3 } from 'iwer';

declare global {
  interface Window {
    lensSweeperEmulator?: XRDevice;
  }
}

export async function installEmulator() {
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true });
  // Start looking at the floor ahead so the placement reticle is immediately visible.
  device.position.set(0, 1.6, 1.6);
  const pitch = -0.64;
  device.quaternion.set(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  device.installSEM(SyntheticEnvironmentModule);
  device.installDevUI(DevUI);
  await device.sem!.loadDefaultEnvironment('open_studio');
  window.lensSweeperEmulator = device;
}
