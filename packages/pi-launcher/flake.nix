{
  description = "Personal pi launcher: lukasl-dev/pi.nix + Playwright-on-Nix";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-25.11";
    flake-utils.url = "github:numtide/flake-utils";
    pi.url = "github:lukasl-dev/pi.nix";
  };

  outputs = { nixpkgs, flake-utils, pi, ... }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };
        piExe = pkgs.lib.getExe pi.packages.${system}.default;
        # Wrap pi so every session carries the Playwright-on-Nix env regardless
        # of cwd. Version-independent: point Playwright at a pinned Nix Chromium
        # via PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH instead of coupling to
        # playwright-driver's version. Chromium is a runtime input, so the
        # profile keeps it as a GC root.
        launcher = pkgs.writeShellApplication {
          name = "pi";
          runtimeInputs = [ pkgs.chromium ];
          text = ''
            export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=${pkgs.chromium}/bin/chromium
            export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
            export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=true
            unset PLAYWRIGHT_BROWSERS_PATH
            exec ${piExe} "$@"
          '';
        };
      in
      {
        packages.default = launcher;
        apps.default = {
          type = "app";
          program = pkgs.lib.getExe launcher;
        };
      });
}
