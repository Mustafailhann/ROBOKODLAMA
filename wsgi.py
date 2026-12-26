"""Vercel entrypoint for the same RoboLab HTTP application used on the LAN."""

from functools import lru_cache
from http import HTTPStatus
from io import BytesIO
from ipaddress import ip_address
import os
from types import SimpleNamespace
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit
from wsgiref.headers import Headers

import psycopg

from postgres_store import PostgresStore
from server_core import APIError, ApplicationHandler, TeacherAccount, teacher_settings


class MissingConfiguration(Exception):
    pass


def database_connection_url():
    configured_url = os.getenv('ROBOLAB_DATABASE_URL')
    if configured_url:
        return configured_url
    provider_url = os.getenv('POSTGRES_URL')
    if not provider_url:
        return None
    parts = urlsplit(provider_url)
    if parts.scheme not in ('postgres', 'postgresql'):
        return provider_url
    # Vercel's Supabase integration adds provider metadata that libpq rejects.
    parameters = parse_qsl(parts.query, keep_blank_values=True)
    libpq_parameters = [(key, value) for key, value in parameters if key != 'supa']
    if libpq_parameters == parameters:
        return provider_url
    return parts._replace(query=urlencode(libpq_parameters, quote_via=quote)).geturl()


@lru_cache(maxsize=1)
def hosted_server():
    database_url = database_connection_url()
    username, password = teacher_settings()
    if not database_url or not password:
        raise MissingConfiguration()
    return SimpleNamespace(store=PostgresStore(database_url), teacher_account=TeacherAccount(username, password),
                           secure=True, full_platform=os.getenv('ROBOLAB_FULL_PLATFORM') == '1')


def request_ip(environ):
    address = environ.get('REMOTE_ADDR', '')
    if os.getenv('VERCEL') == '1':
        address = environ.get('HTTP_X_VERCEL_FORWARDED_FOR') or address
    try:
        return str(ip_address(address.split(',')[0].strip()))
    except ValueError:
        return 'unknown'


class Request(ApplicationHandler):
    def __init__(self, environ):
        self.path = quote(environ.get('PATH_INFO', '/'))
        self.client_address = (request_ip(environ), 0)
        self.headers = Headers([(key[5:].replace('_', '-'), value) for key, value in environ.items()
                                if key.startswith('HTTP_')])
        self.headers['Content-Length'] = environ.get('CONTENT_LENGTH') or '0'
        self.headers['Content-Type'] = environ.get('CONTENT_TYPE') or ''
        self.rfile = environ['wsgi.input']
        self.wfile = BytesIO()
        self.response_headers = []
        self.status = 500

    def send_response(self, status):
        self.status = status

    def send_header(self, name, value):
        self.response_headers.append((name, value))

    def end_headers(self):
        pass


def app(environ, start_response):
    request = Request(environ)
    method = environ['REQUEST_METHOD']
    try:
        if method in ('GET', 'HEAD') and not request.path.startswith('/api/'):
            request.static(unquote(request.path))
        elif method in ('GET', 'HEAD', 'POST'):
            request.server = hosted_server()
            if method == 'POST':
                request.do_POST()
            else:
                request.do_GET()
        else:
            request.reply(405, dict(error='Bu istek yöntemi desteklenmiyor.'))
            request.send_header('Allow', 'GET, HEAD, POST')
    except APIError as error:
        request.reply(error.status, dict(error=error.message))
    except (MissingConfiguration, psycopg.Error, OSError):
        request.reply(503, dict(error='RoboLab sunucu bağlantısı hazır değil. Lütfen daha sonra tekrar dene.'))
    start_response(f'{request.status} {HTTPStatus(request.status).phrase}', request.response_headers)
    return [request.wfile.getvalue()] if method != 'HEAD' else [b'']
