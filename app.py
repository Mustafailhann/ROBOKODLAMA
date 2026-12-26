"""Expose the existing WSGI application to Vercel's Flask runtime."""

from flask import Flask

from wsgi import app as robolab_wsgi


app = Flask(__name__, static_folder=None)
app.wsgi_app = robolab_wsgi
