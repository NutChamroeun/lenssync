// Adapted from VCamSample, copyright Simon Mourier. See LICENSE-VCamSample.txt.
#include "pch.h"
#include "Tools.h"
#include "MFTools.h"
#include "FrameGenerator.h"
#include "MediaStream.h"
#include "MediaSource.h"
#include "Activator.h"

HRESULT Activator::Initialize()
{
    _source = winrt::make_self<MediaSource>();
    RETURN_IF_FAILED(SetUINT32(MF_VIRTUALCAMERA_PROVIDE_ASSOCIATED_CAMERA_SOURCES, 1));
    RETURN_IF_FAILED(SetGUID(MFT_TRANSFORM_CLSID_Attribute, CLSID_VCam));
    RETURN_IF_FAILED(_source->Initialize(this));
    return S_OK;
}

// IMFActivate
STDMETHODIMP Activator::ActivateObject(REFIID riid, void** ppv)
{
    RETURN_HR_IF_NULL(E_POINTER, ppv);
    *ppv = nullptr;

    RETURN_HR_IF(MF_E_SHUTDOWN, !_source);
    RETURN_IF_FAILED(_source->QueryInterface(riid, ppv));
    return S_OK;
}

STDMETHODIMP Activator::ShutdownObject()
{
    return S_OK;
}

STDMETHODIMP Activator::DetachObject()
{
    _source = nullptr;
    return S_OK;
}
