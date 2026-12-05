"""Known values and real raster reprojection; no mocked image processing."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin

from app.raster_analysis import UnsupportedRaster, NotComparable, analyze, compare, open_raster


def make_raster(path, nir=100, x=500000, crs="EPSG:32637", descriptions=("RED", "NIR")):
    with rasterio.open(path,"w",driver="GTiff",height=30,width=30,count=2,dtype="uint16",
                       crs=crs,transform=from_origin(x,6100000,10,10),nodata=0) as dst:
        dst.write(np.full((30,30),100,dtype="uint16"),1)
        dst.write(np.full((30,30),nir,dtype="uint16"),2)
        dst.set_band_description(1,descriptions[0]); dst.set_band_description(2,descriptions[1])
        dst.update_tags(radiometry="reflectance")


def test_ndvi_zones_mask_and_reprojection(tmp_path):
    first=tmp_path/"first.tif"; second=tmp_path/"second.tif"
    make_raster(first); make_raster(second,nir=300)
    before=open_raster(first,1,2)
    metrics,zones,low=analyze(before,.35)
    assert metrics["valid_pixels"]==900 and metrics["mean_ndvi"]==0
    assert metrics["pixel_area_ha"]==.01
    assert len(zones)==1 and zones[0]["area_ha"]==9
    result=compare(before,open_raster(second,1,2))
    assert result["delta_ndvi"]==pytest.approx(.5)
    assert result["improved_area_ha"]==9
    assert result["overlap_fraction"]==1


def test_reject_incompatible_metadata_and_disjoint_images(tmp_path):
    good=tmp_path/"good.tif"; wrong=tmp_path/"wrong.tif"; far=tmp_path/"far.tif"
    make_raster(good)
    make_raster(wrong,descriptions=("BLUE","GREEN"))
    make_raster(far,x=600000)
    with pytest.raises(UnsupportedRaster,match="red_nir_metadata_missing"):
        open_raster(wrong,1,2)
    with pytest.raises(NotComparable,match="insufficient_overlap"):
        compare(open_raster(good,1,2),open_raster(far,1,2))


def test_exclude_nodata_and_zeros(tmp_path):
    path=tmp_path/"masked.tif"
    make_raster(path,nir=300)
    with rasterio.open(path,"r+") as dst:
        red=dst.read(1); nir=dst.read(2)
        red[0,0]=0; nir[0,0]=0
        dst.write(red,1); dst.write(nir,2)
    data=open_raster(path,1,2)
    assert analyze(data,.6)[0]["valid_pixels"]==899


def test_missing_crs_rejected(tmp_path):
    path=tmp_path/"no_crs.tif"
    make_raster(path,crs=None)
    with pytest.raises(UnsupportedRaster,match="geotiff_crs_or_bands_missing"):
        open_raster(path,1,2)
