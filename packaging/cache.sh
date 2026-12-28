# Reuse the existing build cache across the rename. Prefer a separate, new cache if both exist.
cache_root=${XDG_CACHE_HOME:-$HOME/.cache}
cache=$cache_root/goolux-cargo
if [ ! -d "$cache" ] && [ -d "$cache_root/xnloom-cargo" ]; then
  cache=$cache_root/xnloom-cargo
fi
