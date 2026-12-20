#!/bin/sh
# Builds LibreShared.swift with its tests for the Mac (no simulator, no React) and runs them; then type-checks
# LibreAccount.swift against the iPhone SDK with a stub of React's promise types (typecheck only, nothing runs).
set -e
here="$(cd "$(dirname "$0")" && pwd)"; dir="$here/.."; out="$(mktemp -d)"
swiftc -O "$dir/LibreShared.swift" "$here/main.swift" -o "$out/libreshared-tests"
"$out/libreshared-tests"
sdk="$(xcrun --sdk iphoneos --show-sdk-path)"
mkdir -p "$out/stub"
cat > "$out/stub/React.swift" <<'STUB'
import Foundation
public typealias RCTPromiseResolveBlock = (Any?) -> Void
public typealias RCTPromiseRejectBlock = (String?, String?, Error?) -> Void
STUB
swiftc -emit-module -parse-as-library -module-name React -sdk "$sdk" -target arm64-apple-ios16.0 "$out/stub/React.swift" -emit-module-path "$out/stub/React.swiftmodule"
swiftc -typecheck -sdk "$sdk" -target arm64-apple-ios16.0 -I "$out/stub" "$dir/LibreAccount.swift" "$dir/LibreSharedKeychain.swift" "$dir/LibreShared.swift"
echo "ok: LibreAccount.swift type-checks against the iPhone SDK"
rm -rf "$out"
