{
  description = "leanact: Reagent-inspired Hiccup UI and proved Elm Architecture for Lean 4 on React 19";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    flake-parts.url = "github:hercules-ci/flake-parts";
    treefmt-nix.url = "github:numtide/treefmt-nix";
    leankeel.url = "github:conao3/rust-leankeel";
    leankeel.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs =
    inputs:
    inputs.flake-parts.lib.mkFlake { inherit inputs; } {
      imports = [ inputs.treefmt-nix.flakeModule ];
      systems = [
        "x86_64-linux"
        "aarch64-darwin"
      ];
      perSystem =
        {
          pkgs,
          config,
          system,
          ...
        }:
        let
          nodejs = pkgs.nodejs_26;
          pnpm = pkgs.pnpm.override { nodejs-slim = pkgs.nodejs-slim_26; };
          vp = pkgs.writeShellApplication {
            name = "vp";
            runtimeInputs = [
              nodejs
              pnpm
            ];
            text = ''
              workspace_root="$PWD"
              while [[ "$workspace_root" != / && ! -f "$workspace_root/pnpm-workspace.yaml" ]]; do
                workspace_root="$(dirname "$workspace_root")"
              done
              if [[ ! -f "$workspace_root/pnpm-workspace.yaml" ]]; then
                echo "vp must run inside the TypeScript workspace" >&2
                exit 1
              fi
              if [[ "''${1:-}" == install ]]; then
                shift
                exec pnpm install "$@"
              fi
              vp_cli="$workspace_root/node_modules/vite-plus/bin/vp"
              if [[ ! -f "$vp_cli" ]]; then
                echo "The local Vite+ CLI is missing; run 'vp install' first" >&2
                exit 1
              fi
              export PATH="${nodejs}/bin:$workspace_root/node_modules/.bin:$PATH"
              ${pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux ''
                tsrs="$workspace_root/node_modules/.pnpm/node_modules/@tsrs/linux-x64-gnu/tsrs"
                if [[ -f "$tsrs" && -z "''${TSRS_BINARY:-}" ]]; then
                  export TSRS_BINARY="$tsrs-${builtins.baseNameOf pkgs.stdenv.cc.cc.lib.outPath}"
                  if [[ ! -x "$TSRS_BINARY" || "$tsrs" -nt "$TSRS_BINARY" ]]; then
                    ${pkgs.patchelf}/bin/patchelf --set-interpreter ${pkgs.stdenv.cc.bintools.dynamicLinker} \
                      --set-rpath ${pkgs.lib.makeLibraryPath [ pkgs.stdenv.cc.cc ]} \
                      --output "$TSRS_BINARY.$$" "$tsrs"
                    mv "$TSRS_BINARY.$$" "$TSRS_BINARY"
                  fi
                fi
              ''}
              exec ${nodejs}/bin/node "$vp_cli" "$@"
            '';
          };
          src = pkgs.lib.fileset.toSource {
            root = ./.;
            fileset = pkgs.lib.fileset.unions [
              ./lakefile.toml
              ./lean-toolchain
              ./Leanact.lean
              ./Leanact
              ./TestMain.lean
            ];
          };
        in
        {
          packages.default = pkgs.stdenv.mkDerivation {
            pname = "leanact";
            inherit (builtins.fromTOML (builtins.readFile ./lakefile.toml)) version;
            inherit src;
            nativeBuildInputs = [ pkgs.lean4 ];
            buildPhase = ''
              runHook preBuild
              export HOME="$TMPDIR" LEAN_NUM_THREADS="$NIX_BUILD_CORES"
              lake build --wfail Leanact leanact_test
              lake test
              runHook postBuild
            '';
            installPhase = ''
              runHook preInstall
              install -Dm755 .lake/build/bin/leanact_test "$out/bin/leanact_test"
              runHook postInstall
            '';
            meta = {
              description = "Reagent-inspired Hiccup UI and proved Elm Architecture for Lean 4";
              license = pkgs.lib.licenses.asl20;
              mainProgram = "leanact_test";
            };
          };

          treefmt = {
            projectRootFile = "flake.nix";
            programs.nixfmt.enable = true;
          };

          devShells.default = pkgs.mkShell {
            packages = [
              pkgs.lean4
              pkgs.gcc
              pkgs.gnumake
              pkgs.git
              nodejs
              pnpm
              vp
              (inputs.leankeel.packages.${system}.default.overrideAttrs { doCheck = false; })
              config.treefmt.build.wrapper
            ];
          };
        };
    };
}
