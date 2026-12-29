/* The queue of the flight log: whole records in order, over the end of its memory, nothing when full. */
#include <stdlib.h>
#include "check.h"
#include "flightlog_queue.h"

#define QUEUE 1024u
#define COUNT_START 0xFFFFFE00u       /* the counts of the queue wrap soon */

static uint8_t s_memory[QUEUE];

/* Record n: type n, a length and a content that follow from n. */
static uint8_t length_of(unsigned n) { return (uint8_t)(n * 37u % 251u); }

static bool is_record(const uint8_t *at, unsigned n)
{
    if (at[0] != (uint8_t)n || at[1] != length_of(n)) return false;
    for (unsigned k = 0; k < at[1]; ++k)
        if (at[2 + k] != (uint8_t)(n + k)) return false;
    return true;
}

static void test_records_arrive_whole_and_in_order(void)
{
    flog_queue_t q = { .bytes = s_memory, .size = QUEUE, .head = COUNT_START, .tail = COUNT_START };
    uint8_t payload[256], out[300];
    unsigned put = 0, got = 0;
    srand(1);
    for (unsigned k = 0; k < 100000; ++k) {
        const uint8_t length = length_of(put);
        for (unsigned j = 0; j < length; ++j) payload[j] = (uint8_t)(put + j);
        const uint32_t before = flog_queue_filled(&q);
        if (flog_queue_put(&q, (uint8_t)put, payload, length)) ++put;
        else CHECK(flog_queue_filled(&q) == before && before + 2u + length > QUEUE);
        if (rand() % 3) continue;
        const uint32_t bytes = flog_queue_take(&q, out, sizeof(out));
        for (uint32_t at = 0; at < bytes; at += 2u + out[at + 1], ++got)
            CHECK(at + 2u + out[at + 1] <= bytes && is_record(out + at, got));
    }
    CHECK(put > 20000 && put - got < QUEUE);
}

static void test_clear(void)
{
    flog_queue_t q = { .bytes = s_memory, .size = QUEUE };
    uint8_t out[8];
    CHECK(flog_queue_put(&q, 1, "abc", 3) && flog_queue_filled(&q) == 5);
    flog_queue_clear(&q);
    CHECK(flog_queue_filled(&q) == 0 && flog_queue_take(&q, out, sizeof(out)) == 0);
}

int main(void)
{
    test_records_arrive_whole_and_in_order();
    test_clear();
    return check_result("queue of the flight log");
}
