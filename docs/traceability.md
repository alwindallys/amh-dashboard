# What we know about traceability

The reference for how goods are followed from batch to batch and place to place: what the records mean, how they are joined, and what cannot be known. How the Trace page looks is in [traceability-brief.md](traceability-brief.md). The rules run in `database/trace.sql` (amhinsight-database); when a rule changes there, change it here too.

## Principles

- Every line shown is a real record from Accurate, with its own number and reason (keterangan). Records are never summed or hidden.
- Whatever we worked out ourselves says so: "Matched by us".
- Everything tallies: for each batch at each place, units in less units out are its stock.
- The unit is the batch, not the product. Read only.

## Places

| Place | What to know |
| --- | --- |
| Branch | Has its own books in Accurate |
| Medan (Katamso), `MDN` | A branch |
| Medan (Amplas), `AMP` | A warehouse, not a branch. Never merged with Katamso. A sale by Medan to "PT. ALEXA MEDIKA - MEDAN", or a note with "-AMPLS", means goods going to Amplas. Both often book the same shipment |
| Jakarta, `JKT` | A warehouse of ours. Its stock is not shown, as its books do not add up yet |
| Outlet | A customer: hospital, clinic, retail pharmacy, wholesaler or other |
| Supplier, write-off site | Drawn beside the place concerned, as Accurate has no address for most suppliers and none for where goods are destroyed |

## Movements

| Movement | Meaning |
| --- | --- |
| Already in stock | On hand on 1 Jan 2022, supplier not known. A negative balance reads "Below zero at the start" |
| Received | From a supplier |
| Transferred | Between our own places. It has two records: what the sender booked out and what the receiver booked in |
| Delivered | Branch to outlet |
| Returned | Outlet to branch |
| Written off | An adjustment out numbered ADJ/EXP-… or ADJ/ED-…, or whose keterangan says expired (ED), damaged (rusak) or destroyed (pemusnahan). Accurate has no type for it; we read it from there |
| Stock adjusted | Any other adjustment, such as swaps, samples and miscounts |
| In or out, one side only | A branch booked goods in or out and no record on the other side fits |

## Batches

- **One batch, several spellings:** `20260121`, `20260121 / 01-2031` and `20260121 ( JAN 31 )` are one batch when the expiry falls in the same month. Otherwise they stay apart, as a maker can use a number again.
- **Status:** expiring means within 90 days. An expiry year outside 2015 to 2044 is treated as a typing mistake.
- **Unit:** shown only when all branches count the product the same way. Some count boxes and others pieces.

## Joining the two sides of a transfer

Same batch and same document number is a plain match. Otherwise two records are joined only when product and quantity are equal, nothing else fits as well, and one of these holds, tried in this order:

1. The batch agrees, and the numbers differ only by what a branch puts before or after them (`MDN-AMPLS/SJ/1`, `SJ/1A`).
2. The batch and the sender agree, and it arrived within 14 days.
3. The document number agrees and only the batch was written differently (`0501173` sent, `501173` received).

Before that, a whole delivery note that nobody booked in is joined to a receipt when all products and quantities are equal, they share a batch, it came within 14 days and nothing else fits.

A match like this is a strong guess, not proof. With two batch numbers, the transfer is in both batches, so each still tallies.

| What Trace says | What the records hold |
| --- | --- |
| Sent …, Received … | Both sides, each with its own date and number |
| N under this batch | The receiver booked another quantity for this batch. Two batches on one note are often split differently |
| In transit | No received record yet, up to 14 days |
| No received line found | No received record after 14 days. It does not prove that the goods were lost |

**Goods passed on:** when a branch books goods in and out again under the sender's document, they went straight to the last place (Pekanbaru to Amplas, booked by way of Medan).

## What cannot be known

- Who supplied goods already in stock on 1 Jan 2022.
- The time goods moved. Accurate has only the time a document was typed in.
- Jakarta's stock, and what Jakarta delivers to its own customers.
- Which batches are recalled. The page can show it, but no recall list feeds it, so no batch is ever marked.
- Anything after the last nightly load.

## Where the transfers stood on 24 Dec 2026

Counted on the test copy, not on live data. Stock tallied for all 40,242 batch-and-place pairs.

| Transfers | Count |
| --- | --- |
| Received in full, same number | 50,502 |
| Received in full, another document number | 22,966 |
| Received under another batch number | 3,308 |
| Received, different quantity | 2,460 |
| Received, but 0 under this batch | 1,345 |
| No received line found | 3,609 |
| In transit | 130 |

Records with only one side: 5,463 came in without a sender, 1,490 went out without a receiver.

## Where it runs

The nightly load builds `trace_move`, `trace_stock`, `trace_batch` and `trace_place`; `server/trace.ts` reads them, one query per click. When their shape changes, release the nightly load and let it run before the Dashboard, or Trace stops working.
