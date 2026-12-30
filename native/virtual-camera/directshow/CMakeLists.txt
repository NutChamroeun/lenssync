# Preserve the preview filter CLSID so an in-place upgrade replaces its device.
include(FetchContent)
FetchContent_Declare(capture GIT_REPOSITORY https://github.com/schellingb/UnityCapture.git
  GIT_TAG 3ed54c325e0ad71afcf4f246c07e5e17b3d7f2d2)
FetchContent_MakeAvailable(capture)
set(src "${capture_SOURCE_DIR}/Source")
file(READ "${src}/UnityCaptureFilter.cpp" filter)
string(REPLACE "Unity Video Capture" "LensSync Virtual Camera (Meet)" filter "${filter}")
string(REPLACE "0x5c2cd55c" "0xa3ec6127" filter "${filter}")
string(REPLACE "Unity has" "LensSync has" filter "${filter}")
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/Filter.cpp" "${filter}")
add_library(LensSyncCamera SHARED "${CMAKE_CURRENT_BINARY_DIR}/Filter.cpp"
  "${src}/streams.cpp" "${src}/UnityCaptureFilter.def")
target_include_directories(LensSyncCamera PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}" "${WIL_INCLUDE}" "${src}")
target_compile_definitions(LensSyncCamera PRIVATE _WINDOWS _USRDLL _MBCS)
target_link_libraries(LensSyncCamera PRIVATE strmiids winmm ole32 oleaut32 uuid advapi32)
set_target_properties(LensSyncCamera PROPERTIES CXX_STANDARD 14
  MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
