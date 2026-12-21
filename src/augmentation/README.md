# Balancing and augmentation (D:\Ruby\nsl_fourth\Dataset)

Run from `D:\Ruby\nsl_fourth`:

```
python src\augmentation\balance_and_augment.py            dry run: read the table
python src\augmentation\balance_and_augment.py --apply
python src\augmentation\balance_and_augment.py --undo     reverse it
```

Result: every class has exactly **224 train, 48 val, 48 test** (320 = 70 : 15 : 15).
Change it with `--total` (a multiple of 20): for example, `--total 340` gives 238 / 51 / 51.

**How it gets there, per class:**
1. The real clips are split 70 : 15 : 15. Old word copies (`aug_…` from the old project), and the clips they
   were made from, stay in train.
2. Each split is filled to its target with copies made only from that split's own real clips. The copies
   use the same transforms as before (`augment_transforms.py`, 2 random ones per copy).
   So no clip, or copy of a clip, is in two splits.
3. Extra files are moved to `Dataset\_unused\`, never deleted.

It works on the dataset in any state, including after `balance_dataset.py` and `generate_augmented.py`, and
running it again changes nothing. The table shows real clips vs copies per split: report those numbers.
`split_manifest.csv` records every copy's source clip and transforms. Changes are logged in
`final_balance_log.csv`.

`balance_dataset.py` and `generate_augmented.py` are the earlier two-step version (val/test capped at 39,
train 182). They are no longer needed.
