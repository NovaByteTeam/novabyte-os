'use strict';

// js/core/services/connectivity.js — composed NovaConnectivity surface.
//
// connectivity.js moved verbatim into the NovaLib library os.connectivity
// (shared-JavaScript-to-NovaLib refactor, phase I whole-file conversion);
// every implementation now lives in js/libraries/. This file remains as
// the composed module for the importers of this exact path (the test
// suites; Node's require(esm) and the vite import() pipeline both get the
// same bindings): it evaluates the library entry — which installs the
// classic window surface exactly like the original script tag did — and
// re-exports the original surface and the members its importers destructure with zero logic
// duplicated here.

import { NovaConnectivity } from '../../libraries/os.connectivity/connectivity.js';

export default NovaConnectivity;
export { NovaConnectivity };
export const { getStatus, getWifiNetworks, setNetworkingEnabled, setWifiEnabled, connectWifi, disconnectWifi, setBluetoothEnabled, scanBluetooth, pairBluetooth, connectBluetooth, disconnectBluetooth, forgetBluetooth, parseWifiRows, parseBluetoothDevices, validateBluetoothAddress } = NovaConnectivity;
