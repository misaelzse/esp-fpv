/* afc2_measure() of the afc.h that the include path leads to, under the name MEASURE. */
#include "afc.h"
#include "phase8_gain_lut.h"

afc2_result_t MEASURE(const uint8_t *samples, size_t bytes);
afc2_result_t MEASURE(const uint8_t *samples, size_t bytes) { return afc2_measure(samples, bytes, c5vrx_phase8_gain_lut); }
