import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote

from backend.api.routes import archive


class ArchiveFilenameTests(unittest.IsolatedAsyncioTestCase):
    async def test_archive_attachment_names(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(archive, "DOWNLOAD_DIR", tmp):
            for name in ("sample", "\u4e2d\u6587 video"):
                with self.subTest(name=name):
                    folder = Path(tmp, name)
                    folder.mkdir()
                    filename = name + ".webm"
                    (folder / filename).write_bytes(b"video")
                    file = await archive.download_file(str(Path(name, filename)))
                    zipped = await archive.download_zip(name)
                    for response, expected in ((file, filename), (zipped, name + ".zip")):
                        header = response.headers["content-disposition"]
                        if name == "sample":
                            self.assertEqual(header, f'attachment; filename="{expected}"')
                        else:
                            prefix = "attachment; filename*=utf-8''"
                            self.assertTrue(header.startswith(prefix))
                            self.assertEqual(unquote(header[len(prefix):]), expected)
                    data = b"".join([chunk async for chunk in zipped.body_iterator])
                    with zipfile.ZipFile(io.BytesIO(data)) as result:
                        self.assertEqual(result.read(f"{name}/{filename}"), b"video")
