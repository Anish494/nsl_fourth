# Extracting MediaPipe landmarks from the NSL letter videos

This turns the letter videos (consonants and vowels) into small landmark files that we use to train the
SanketSetu sign model. Every person who runs it must produce **exactly the same kind of data**, so please
follow the steps as written: same Python version, same package versions, same commands.

The videos stay on your computer. You only send back one zip file (around 50–150 MB).

Each step has a **Windows** and a **Mac** version. On Windows, use **Command Prompt** (cmd), not PowerShell.
On a Mac, use **Terminal**.

---

## Step 1. Install Python 3.11 and Git

Use **Python 3.11** specifically. Newer versions (3.12, 3.13) may fail to install MediaPipe 0.10.21.

**Windows**
1. Download Python 3.11 from https://www.python.org/downloads/windows/ (the "Windows installer (64-bit)").
   During install, tick **"Add python.exe to PATH"**.
2. Download Git from https://git-scm.com/download/win and install it with the default options.
3. Open a new Command Prompt and check:
   ```
   py -3.11 --version
   git --version
   ```
   You should see `Python 3.11.x` and a git version.

**Mac**
1. Install Homebrew if you don't have it: follow https://brew.sh (one command to paste into Terminal).
2. Then:
   ```
   brew install python@3.11 git
   python3.11 --version
   ```
   You should see `Python 3.11.x`.

---

## Step 2. Get the code

**Windows**
```
cd %USERPROFILE%\Desktop
git clone https://github.com/Anish494/nsl_fourth.git
cd nsl_fourth\nsl-platform
```

**Mac**
```
cd ~/Desktop
git clone https://github.com/Anish494/nsl_fourth.git
cd nsl_fourth/nsl-platform
```

If `git clone` asks you to sign in, ask Anish to give your GitHub account access to the repository.

**Every command from here on is run inside the `nsl-platform` folder.**

---

## Step 3. Create the Python environment and install the packages

**Windows**
```
py -3.11 -m venv venv
venv\Scripts\activate.bat
pip install mediapipe==0.10.21 opencv-contrib-python==4.11.0.86 numpy==1.26.4 protobuf==4.25.9 PyYAML torch
```

**Mac**
```
python3.11 -m venv venv
source venv/bin/activate
pip install mediapipe==0.10.21 opencv-contrib-python==4.11.0.86 numpy==1.26.4 protobuf==4.25.9 PyYAML torch
```

After activating, your prompt starts with `(venv)`. If you close the window, activate again before
continuing (`venv\Scripts\activate.bat` on Windows, `source venv/bin/activate` on Mac).

Check that it worked:
```
python -c "import mediapipe, cv2, numpy; print(mediapipe.__version__, cv2.__version__, numpy.__version__)"
```
It must print `0.10.21 4.11.0 1.26.4`. If the versions differ, stop and ask; different versions can
give slightly different coordinates.

---

## Step 4. Check the dataset folder

The dataset folder must contain one folder per letter, named like in `scripts/labels.csv`
(KA, KHA, GA, … A, AA, …). Upper or lower case and the order don't matter. Inside each letter folder are
that letter's videos (.mp4, .mov, .avi, .mkv, …):

```
dataset/
  KA/     01.mp4  02.mp4  ...
  KHA/    ...
  T_SHA/  ...
  A/      ...
```

Don't rename, rotate, mirror or edit the videos.

Below, replace the example paths with your own:
- Windows example: `D:\nsl_dataset`
- Mac example: `~/Desktop/nsl_dataset`  (tip: drag the folder into Terminal to paste its path)

---

## Step 5. Test on two letters first (about 1 minute)

Make a small test folder with copies of **two** letter folders (for example KA and A), then run:

**Windows**
```
python -m scripts.extract_landmarks D:\nsl_test D:\landmarks_test --labels scripts\labels.csv
```

**Mac**
```
python -m scripts.extract_landmarks ~/Desktop/nsl_test ~/Desktop/landmarks_test --labels scripts/labels.csv
```

What you should see:
- lines like `missing folder for KHA (ख)`: normal here, because the test folder has only two letters;
- one line per video, e.g. `[3/22] क/05.npy: 64 frames, hands in 60`;
- a table at the end with the number of videos per letter.

"hands in" should be close to the number of frames. If many videos say
`<- few hand frames, check this video`, stop and tell Anish: the hands may be out of view, too dark or
too small.

You can delete the test folders afterwards.

---

## Step 6. Run the full extraction

Use your own name in the output folder (e.g. `landmarks_anish`, `landmarks_ram`), so the two results
never get mixed up.

**Windows**
```
python -m scripts.extract_landmarks D:\nsl_dataset D:\landmarks_YOURNAME --labels scripts\labels.csv --workers 4
```

**Mac** (`caffeinate -i` stops the Mac from sleeping during the run; keep it plugged in)
```
caffeinate -i python -m scripts.extract_landmarks ~/Desktop/nsl_dataset ~/Desktop/landmarks_YOURNAME --labels scripts/labels.csv --workers 4
```

- `--workers 4` runs 4 videos at a time. If the computer becomes very slow or runs out of memory, use
  `--workers 2`. On a fast machine with 8+ cores, `--workers 6` is fine.
- It can take from 30 minutes to a few hours, depending on the computer and the video lengths.
- **If it stops** (crash, closed window, power cut): activate the environment again and run the
  **same command**. It skips the videos already done and continues.
- Messages at the start like `KHA (ख): found 12 videos, labels.csv says 14` just tell you the count
  differs from our list. Note them down and send them with your results.

Do **not** add `--trim`. Trimming is decided later, during training.

---

## Step 7. Check the result

Run the same command once more. It should say `0 to extract` and print the table again:

```
class            samples  frames(min/median/max)
अ                      8  41/63/97
क                     14  38/70/120
...
```

Check that every letter is there and the counts look right. The folder now holds one folder per letter
with `.npy` files, and a `manifest.csv`.

---

## Step 8. Zip and send it

**Windows**: in File Explorer, right-click `landmarks_YOURNAME` → **Send to** → **Compressed (zipped) folder**.

**Mac**
```
cd ~/Desktop
zip -r landmarks_YOURNAME.zip landmarks_YOURNAME
```

Send `landmarks_YOURNAME.zip` to Anish (Google Drive, WeTransfer, a USB stick, …), together with any
warnings you noted in Steps 5–7. Don't send the videos.

---

## Problems

| Problem | Fix |
|---|---|
| `'py' is not recognized` / `python3.11: command not found` | Python 3.11 isn't installed or not on PATH. Redo Step 1, then open a **new** window. |
| `No module named 'app'` or `No module named 'scripts'` | You're not in the `nsl-platform` folder. `cd` into it (Step 2). |
| `No module named 'mediapipe'` (or cv2) | The environment isn't active. Run the activate command from Step 3. |
| `pip install mediapipe==0.10.21` fails | Usually the wrong Python version. Check `python --version` inside the venv says 3.11. |
| `No videos found` | The path points at the wrong folder. It must be the folder that *contains* KA, KHA, … |
| `skipped folder XYZ: not in labels.csv` | That folder name isn't in our list. Tell Anish the folder name. |
| Mac: "python wants to access files on Desktop" | Click Allow. |
| Very slow / computer freezes | Use `--workers 2`. |

---

## For Anish: after the zips arrive

Unzip each next to the others, then train on all of them together (from `nsl-platform`, environment active):
```
python -m scripts.train_sign_model D:\landmarks_anish D:\landmarks_ram --out sign_model_alphabet
```
Optionally try `--trim` as well and compare the `report.txt` of the two runs. The results go in
`sign_model_alphabet\`: `best_model.pth`, `class_mapping.json`, `config.yaml` and `report.txt`.
