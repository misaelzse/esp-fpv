/* A failed check prints its place and lets the test go on. */
#pragma once
#include <stdio.h>

static unsigned s_failures;
#define CHECK(what) do { if (!(what)) { printf("FAIL %s:%d %s\n", __func__, __LINE__, #what); ++s_failures; } } while (0)

/* Result of a test program, for the end of main(). */
static inline int check_result(const char *subject)
{
    printf("%-4s %s", s_failures ? "FAIL" : "ok", subject);
    if (s_failures) printf(": %u checks failed", s_failures);
    printf("\n");
    return s_failures != 0;
}
