"""Bounded multispectral raster analysis; input values must be reflectance."""
from __future__ import annotations

import math
import os
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import shapes
from rasterio.warp import Resampling, reproject, transform_geom
from shapely.geometry import shape, mapping

VERSION = "ndvi-v1"
MAX_PIXELS = int(os.getenv("ANALYSIS_MAX_PIXELS", "4000000"))
MAX_ZONES = int(os.getenv("ANALYSIS_MAX_ZONES", "128"))
MIN_OVERLAP = float(os.getenv("ANALYSIS_MIN_OVERLAP", "0.60"))
MIN_VALID_PIXELS = int(os.getenv("ANALYSIS_MIN_VALID_PIXELS", "20"))
CHANGE_THRESHOLD = float(os.getenv("ANALYSIS_CHANGE_THRESHOLD", "0.10"))


class UnsupportedRaster(ValueError):
    pass


class NotComparable(ValueError):
    pass


@dataclass
class RasterData:
    ndvi: np.ndarray
    valid: np.ndarray
    transform: object
    crs: object
    pixel_area_ha: float | None
    calibration: tuple


def open_raster(path: Path, red_band: int, nir_band: int) -> RasterData:
    if not path.is_file() or path.stat().st_size > 25 * 1024 * 1024:
        raise UnsupportedRaster("file_missing_or_too_large")
    try:
        with rasterio.open(path) as src:
            if src.driver != "GTiff" or src.count < 2 or src.crs is None:
                raise UnsupportedRaster("geotiff_crs_or_bands_missing")
            if src.width * src.height > MAX_PIXELS or src.width < 1 or src.height < 1:
                raise UnsupportedRaster("raster_too_large")
            if red_band == nir_band or not (1 <= red_band <= src.count and 1 <= nir_band <= src.count):
                raise UnsupportedRaster("invalid_band_index")
            desc = tuple((d or "").lower().replace("-", " ") for d in src.descriptions)
            if "red" not in desc[red_band-1] or not any(s in desc[nir_band-1] for s in ("nir", "near infrared", "near ir")):
                raise UnsupportedRaster("red_nir_metadata_missing")
            if src.tags().get("radiometry", "").lower() != "reflectance":
                raise UnsupportedRaster("reflectance_metadata_missing")
            if not all(math.isfinite(x) for x in src.transform[:6]) or abs(src.transform.a * src.transform.e - src.transform.b * src.transform.d) < 1e-14:
                raise UnsupportedRaster("invalid_transform")
            red = src.read(red_band, masked=True).astype("float32")
            nir = src.read(nir_band, masked=True).astype("float32")
            red_scale, nir_scale = src.scales[red_band-1], src.scales[nir_band-1]
            red_offset, nir_offset = src.offsets[red_band-1], src.offsets[nir_band-1]
            if not all(math.isfinite(x) and x >= 0 for x in (red_scale, nir_scale)) or not all(math.isfinite(x) for x in (red_offset, nir_offset)):
                raise UnsupportedRaster("invalid_calibration")
            r = np.ma.filled(red, np.nan) * red_scale + red_offset
            n = np.ma.filled(nir, np.nan) * nir_scale + nir_offset
            denom = r + n
            valid = np.isfinite(r) & np.isfinite(n) & (r >= 0) & (n >= 0) & (denom > 0)
            ndvi = np.full(r.shape, np.nan, dtype="float32")
            np.divide(n - r, denom, out=ndvi, where=valid)
            valid &= np.isfinite(ndvi) & (ndvi >= -1) & (ndvi <= 1)
            factor = src.crs.linear_units_factor[1] if src.crs.is_projected else None
            pixel_area = abs(src.transform.a * src.transform.e - src.transform.b * src.transform.d) * factor**2 / 10000 if factor else None
            calibration = (str(src.crs), red_band, nir_band, red_scale, nir_scale, red_offset, nir_offset, "reflectance")
            return RasterData(ndvi, valid, src.transform, src.crs, pixel_area, calibration)
    except rasterio.errors.RasterioIOError as exc:
        raise UnsupportedRaster("invalid_geotiff") from exc


def geojson(geometry, crs):
    if geometry.is_empty:
        return None
    return transform_geom(crs, "EPSG:4326", mapping(geometry), precision=7)


def footprint(r: RasterData):
    from shapely.geometry import Polygon
    h, w = r.ndvi.shape
    pts = [r.transform * xy for xy in ((0, 0), (w, 0), (w, h), (0, h))]
    return geojson(Polygon(pts), r.crs)


def zones_for_mask(r: RasterData, mask: np.ndarray, prefix: str):
    # Polygonise connected patches; bounded before materialising geometry in PostgreSQL.
    collected = []
    for geometry, value in shapes(mask.astype("uint8"), mask=mask, transform=r.transform, connectivity=8):
        if not value:
            continue
        collected.append(shape(geometry))
        if len(collected) > MAX_ZONES:
            raise UnsupportedRaster("too_many_zones")
    result = []
    for idx, polygon in enumerate(collected, start=1):
        # Pixel counts refer to the full mask; per-patch counts are calculated by rasterising.
        from rasterio.features import geometry_mask
        local = ~geometry_mask([mapping(polygon)], out_shape=mask.shape, transform=r.transform, all_touched=False) & mask
        count = int(local.sum())
        if count:
            result.append({"zone_code": f"{prefix}-{idx}", "geometry": geojson(polygon, r.crs),
                           "pixel_count": count, "mean_ndvi": float(r.ndvi[local].mean()),
                           "area_ha": count * r.pixel_area_ha if r.pixel_area_ha else None})
    return result


def analyze(r: RasterData, threshold: float):
    count = int(r.valid.sum())
    if count == 0:
        raise UnsupportedRaster("no_valid_pixels")
    low = r.valid & (r.ndvi < threshold)
    zones = zones_for_mask(r, low, "LOW")
    metrics = {"valid_pixels": count, "valid_fraction": round(count / r.valid.size, 6),
               "mean_ndvi": float(r.ndvi[r.valid].mean()), "low_pixels": int(low.sum()),
               "pixel_area_ha": r.pixel_area_ha, "area_method": "projected_crs_affine" if r.pixel_area_ha else "unavailable_geographic_crs",
               "calibration": list(r.calibration), "threshold": threshold, "algorithm_version": VERSION}
    return metrics, zones, low


def compare(before: RasterData, after: RasterData):
    if before.calibration[1:] != after.calibration[1:]:
        raise NotComparable("different_bands_or_calibration")
    if before.pixel_area_ha is None or after.pixel_area_ha is None:
        raise NotComparable("projected_crs_required_for_area")
    if before.ndvi.size > MAX_PIXELS or after.ndvi.size > MAX_PIXELS:
        raise NotComparable("raster_too_large")
    aligned = np.full(before.ndvi.shape, np.nan, dtype="float32")
    reproject(after.ndvi, aligned, src_transform=after.transform, src_crs=after.crs,
              dst_transform=before.transform, dst_crs=before.crs, src_nodata=np.nan,
              dst_nodata=np.nan, resampling=Resampling.bilinear)
    before_valid = before.valid
    valid = before_valid & np.isfinite(aligned)
    count = int(valid.sum())
    overlap_ha = count * before.pixel_area_ha
    before_fraction = overlap_ha / max(before.pixel_area_ha, int(before_valid.sum()) * before.pixel_area_ha)
    after_fraction = overlap_ha / max(after.pixel_area_ha, int(after.valid.sum()) * after.pixel_area_ha)
    coverage = min(1.0, before_fraction, after_fraction)
    if coverage < MIN_OVERLAP or count < MIN_VALID_PIXELS:
        raise NotComparable("insufficient_overlap_or_valid_pixels")
    delta = aligned - before.ndvi
    improvement = valid & (delta >= CHANGE_THRESHOLD)
    deterioration = valid & (delta <= -CHANGE_THRESHOLD)
    zones = zones_for_mask(before, improvement, "IMPROVED") + zones_for_mask(before, deterioration, "WORSE")
    return {"overlap_fraction": round(coverage, 6),
            "coverage_before": round(min(1.0,before_fraction), 6),
            "coverage_after": round(min(1.0,after_fraction), 6), "valid_pixels": count,
            "min_overlap": MIN_OVERLAP, "min_valid_pixels": MIN_VALID_PIXELS,
            "change_threshold": CHANGE_THRESHOLD, "mean_before": float(before.ndvi[valid].mean()),
            "mean_after": float(aligned[valid].mean()), "delta_ndvi": float(delta[valid].mean()),
            "improved_area_ha": int(improvement.sum()) * before.pixel_area_ha,
            "worsened_area_ha": int(deterioration.sum()) * before.pixel_area_ha,
            "area_method": "projected_crs_affine", "zones": zones,
            "algorithm_version": VERSION}
